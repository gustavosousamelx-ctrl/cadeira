/* Cópia de segurança em arquivo (funciona com Postgres gerenciado e com o banco embutido).
   exportAll: todas as tabelas em JSON compactado (gzip). importAll: restaura num banco NOVO e vazio. */
import { gzipSync, gunzipSync } from 'node:zlib';
import { scryptSync, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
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
      if (rows.length) {
        // só as colunas que vieram no backup: colunas criadas depois (backup antigo) ficam com o valor padrão
        const have = new Set((await q.all(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [t])).map((c: any) => c.column_name));
        const cols = Object.keys(rows[0] as object).filter((c) => have.has(c)).map((c) => `"${c.replace(/"/g, '')}"`).join(', ');
        await q.exec(`insert into "${t}" (${cols}) overriding system value select ${cols} from jsonb_populate_recordset(null::"${t}", $1::jsonb)`, [JSON.stringify(rows)]);
      }
      counts[t] = rows.length;
      // identidades (ex.: auditoria) continuam a partir do maior número restaurado
      for (const c of await q.all(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 and is_identity = 'YES'`, [t]))
        await q.one(`select setval(pg_get_serial_sequence('"${t}"', $1), greatest((select coalesce(max("${c.column_name}"), 0) from "${t}"), 1))`, [c.column_name]);
    }
    return counts;
  });
}

/* Backup trancado: AES-256-GCM com chave derivada (scrypt) da senha que o administrador escolhe ao baixar.
   Sem a senha, o arquivo não revela nada; qualquer alteração no arquivo é detectada. */
const MAGIC = Buffer.from('CADEIRA-ENC1');
const kdf = (pass: string, salt: Buffer) => scryptSync(pass.normalize('NFC'), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
export function encryptBackup(gz: Buffer, pass: string) {
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', kdf(pass, salt), iv);
  const body = Buffer.concat([c.update(gz), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}
export function decryptBackup(file: Buffer, pass: string) {
  if (!file.subarray(0, MAGIC.length).equals(MAGIC)) return file; // arquivo antigo, sem tranca
  const o = MAGIC.length, salt = file.subarray(o, o + 16), iv = file.subarray(o + 16, o + 28), tag = file.subarray(o + 28, o + 44);
  const d = createDecipheriv('aes-256-gcm', kdf(pass, salt), iv); d.setAuthTag(tag);
  try { return Buffer.concat([d.update(file.subarray(o + 44)), d.final()]); }
  catch { throw new Error('Senha do backup errada (ou arquivo alterado).'); }
}
