/* Cópia de segurança em arquivo (funciona com Postgres gerenciado e com o banco embutido).
   exportAll: todas as tabelas em JSON compactado (gzip). importAll: restaura num banco NOVO e vazio. */
import { gzipSync, gunzipSync } from 'node:zlib';
import type { Db } from './db.ts';

const FORMAT = 'cadeira-dump-1';

/** Tabelas em ordem de dependência (quem é referenciado vem antes), lidas do próprio banco. */
async function tablesInOrder(q: any): Promise<string[]> {
  const tables: string[] = (await q.all(`select tablename from pg_tables where schemaname = 'public' and tablename <> 'schema_migrations' order by tablename`)).map((r: any) => r.tablename);
  const deps = await q.all(`select c.conrelid::regclass::text child, c.confrelid::regclass::text parent
    from pg_constraint c join pg_namespace n on n.oid = c.connamespace where c.contype = 'f' and n.nspname = 'public'`);
  const out: string[] = [], seen = new Set<string>();
  const visit = (t: string, stack: Set<string>) => {
    if (seen.has(t) || stack.has(t)) return;
    stack.add(t);
    for (const d of deps) if (d.child === t && d.parent !== t && tables.includes(d.parent)) visit(d.parent, stack);
    stack.delete(t); seen.add(t); out.push(t);
  };
  for (const t of tables) visit(t, new Set());
  return out;
}

export async function exportAll(db: Db): Promise<{ gz: Buffer; counts: Record<string, number> }> {
  return db.system(async (q) => {
    const order = await tablesInOrder(q);
    const tables: Record<string, unknown[]> = {}, counts: Record<string, number> = {};
    for (const t of order) {
      const rows = (await q.all(`select to_jsonb(x) r from "${t}" x`)).map((r: any) => r.r);
      tables[t] = rows; counts[t] = rows.length;
    }
    const migrations = (await q.all('select version from schema_migrations order by version')).map((r: any) => r.version);
    const body = JSON.stringify({ format: FORMAT, at: new Date().toISOString(), migrations, order, tables });
    return { gz: gzipSync(body), counts };
  });
}

/** Restaura num banco recém-criado (só com as migrações). Recusa se já houver contas ou negócios. */
export async function importAll(db: Db, gz: Buffer) {
  const dump = JSON.parse(gunzipSync(gz).toString('utf8'));
  if (dump.format !== FORMAT) throw new Error('Arquivo de backup desconhecido.');
  return db.system(async (q) => {
    const have = (await q.all('select version from schema_migrations order by version')).map((r: any) => r.version);
    const missing = (dump.migrations as string[]).filter((m) => !have.includes(m));
    if (missing.length) throw new Error('Este banco está com o sistema mais antigo que o backup. Atualize antes: ' + missing.join(', '));
    const n = await q.one('select (select count(*) from users)::int u, (select count(*) from shops)::int s');
    if (n?.u || n?.s) throw new Error('O banco de destino já tem dados. Restaure num banco novo e vazio.');
    const order: string[] = (await tablesInOrder(q)).filter((t) => t in dump.tables);
    await q.exec(`truncate ${order.map((t) => `"${t}"`).join(', ')} cascade`);
    const counts: Record<string, number> = {};
    for (const t of order) {
      const rows = dump.tables[t] as unknown[];
      if (rows.length) await q.exec(`insert into "${t}" overriding system value select * from jsonb_populate_recordset(null::"${t}", $1::jsonb)`, [JSON.stringify(rows)]);
      counts[t] = rows.length;
      // identidades (ex.: auditoria) continuam a partir do maior número restaurado
      for (const c of await q.all(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 and is_identity = 'YES'`, [t]))
        await q.one(`select setval(pg_get_serial_sequence('"${t}"', $1), greatest((select coalesce(max("${c.column_name}"), 0) from "${t}"), 1))`, [c.column_name]);
    }
    return counts;
  });
}
