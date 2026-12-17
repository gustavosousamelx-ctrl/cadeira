// Cria uma senha nova para uma conta de administrador, direto no banco (quando o "esqueci a senha" não manda e-mail).
// Uso: no terminal, defina DATABASE_URL com o link do Neon e rode `npm run nova-senha`.
// A senha é digitada escondida e nunca aparece na tela nem fica salva em arquivo.
import { createInterface } from 'node:readline';
import { execFileSync } from 'node:child_process';
import { openPgDb } from '../src/db/db.ts';
import { hashPassword } from '../src/lib/core.ts';

// sem DATABASE_URL, no Windows lê o link copiado (área de transferência); o link nunca é mostrado
let url = process.env.DATABASE_URL?.trim();
if (!url && process.platform === 'win32') {
  try { url = execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard -Raw'], { encoding: 'utf8' }).trim(); } catch { url = ''; }
}
if (!url || !/^postgres(ql)?:\/\/\S+$/.test(url)) {
  console.error('Não achei o link do banco. No Neon, clique em Connect, copie o link (postgresql://...) e rode de novo.');
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
let muted = false;
(rl as any)._writeToOutput = (s: string) => { if (!muted || s.includes('\n')) process.stdout.write(muted ? '\n' : s); };
const ask = (q: string, hide = false) => new Promise<string>((res) => { muted = false; process.stdout.write(q); muted = hide; rl.question('', (a) => { muted = false; res(a); }); });

const db = await openPgDb(url, { ssl: process.env.DATABASE_SSL !== '0', max: 1 });
try {
  const admins = await db.system((q) => q.all<{ email: string }>('select email from users where is_platform_admin order by created_at'));
  if (!admins.length) { console.error('Nenhuma conta de administrador encontrada.'); process.exitCode = 1; }
  else {
    console.log('\nContas de administrador:');
    admins.forEach((a, i) => console.log(`  ${i + 1}) ${a.email}`));
    const n = Number(await ask('\nNúmero da conta: '));
    const email = admins[n - 1]?.email;
    if (!email) throw new Error('Número inválido.');
    const pw = await ask('Senha nova (8+ caracteres, não aparece): ', true);
    const pw2 = await ask('Repita a senha nova: ', true);
    if (pw.length < 8) throw new Error('A senha precisa de pelo menos 8 caracteres.');
    if (pw !== pw2) throw new Error('As duas senhas não são iguais.');
    const hash = await hashPassword(pw);
    await db.system(async (q) => {
      const u = await q.one<{ id: string }>('update users set password_hash = $1 where email = $2 and is_platform_admin returning id', [hash, email]);
      if (!u) throw new Error('Conta não encontrada.');
      await q.exec('delete from sessions where user_id = $1', [u.id]);
      await q.exec(`insert into audit_log (action, entity, entity_id, meta) values ('admin.password_reset','user',$1,$2)`, [u.id, JSON.stringify({ via: 'script' })]);
    });
    console.log(`\nPronto. Entre em /entrar com ${email} e a senha nova.`);
  }
} catch (e) {
  console.error('\nErro:', (e as Error).message);
  process.exitCode = 1;
} finally {
  rl.close();
  await db.close();
}
