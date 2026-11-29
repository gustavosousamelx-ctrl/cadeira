// Restaura o arquivo baixado em Admin → Backup num banco NOVO e vazio. Pede a senha usada para trancar (ou use BACKUP_SENHA).
// Postgres (ex.: um projeto ou branch novo no Neon):  DATABASE_URL="..." node scripts/restaurar-backup.ts cadeira-backup.trancado
// Banco embutido, para conferir o arquivo no PC:      node scripts/restaurar-backup.ts cadeira-backup.trancado data/conferencia
// Depois confira os números impressos e só então aponte o site para o banco restaurado.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { openDb, openPgDb } from '../src/db/db.ts';
import { importAll, decryptBackup } from '../src/db/dump.ts';
import { createInterface } from 'node:readline/promises';

const [file, dir] = process.argv.slice(2);
if (!file) { console.error('Uso: node scripts/restaurar-backup.ts <arquivo.trancado> [diretório-novo]'); process.exit(1); }
if (!process.env.DATABASE_URL && !dir) { console.error('Informe DATABASE_URL (banco novo) ou um diretório novo para o banco embutido.'); process.exit(1); }
if (dir && existsSync(dir) && readdirSync(dir).length) { console.error('O diretório precisa estar vazio.'); process.exit(1); }
const db = process.env.DATABASE_URL ? await openPgDb(process.env.DATABASE_URL, { ssl: process.env.DATABASE_SSL !== '0', max: 2 }) : await openDb(dir);
try {
  const raw = readFileSync(file);
  let pass = process.env.BACKUP_SENHA ?? '';
  if (!pass && raw.subarray(0, 12).toString() === 'CADEIRA-ENC1') { const rl = createInterface({ input: process.stdin, output: process.stdout }); pass = await rl.question('Senha do backup: '); rl.close(); }
  const counts = await importAll(db, decryptBackup(raw, pass));
  console.log('Restaurado:', Object.entries(counts).filter(([, n]) => n).map(([t, n]) => `${t} ${n}`).join(', '));
} catch (e) { console.error('Não restaurado:', (e as Error).message); process.exitCode = 1; }
await db.close();
