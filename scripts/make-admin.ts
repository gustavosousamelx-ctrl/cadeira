// Concede acesso à administração a uma conta existente cuja identidade o operador já confirmou.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, openPgDb } from '../src/db/db.ts';

const id = process.argv[2]?.trim() ?? '';
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
  console.error('Informe o ID da conta: npm run make-admin -- <id-da-conta>');
  process.exit(1);
}

const db = process.env.DATABASE_URL
  ? await openPgDb(process.env.DATABASE_URL, { ssl: process.env.DATABASE_SSL !== '0', max: 1 })
  : await openDb(process.env.DATA_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'pg'));
try {
  const result = await db.system(async (q) => {
    const user = await q.one('update users set is_platform_admin = true where id = $1 and not is_platform_admin returning id', [id]);
    if (!user) return (await q.one('select 1 from users where id = $1', [id])) ? 'existing' : 'missing';
    await q.exec('delete from sessions where user_id = $1', [id]);
    await q.exec(`insert into audit_log (action, entity, entity_id, meta)
      values ('admin.granted','user',$1,$2)`, [id, JSON.stringify({ via: 'script', target_user_id: id })]);
    return 'granted';
  });
  if (result === 'missing') {
    console.error('Nenhuma conta com esse ID.');
    process.exitCode = 1;
  } else {
    console.log(result === 'granted' ? 'Acesso concedido. Entre novamente e acesse /admin.' : 'A conta já possui acesso administrativo.');
  }
} finally {
  await db.close();
}
