// Backup do admin: baixa tudo, restaura num banco novo com os mesmos dados (inclusive fotos e auditoria),
// recusa restaurar por cima de dados e só administrador baixa.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import { env, THU } from './helpers.ts';
import { openDb } from '../src/db/db.ts';
import { importAll, decryptBackup } from '../src/db/dump.ts';
import { localToUtc } from '../src/lib/core.ts';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);

describe('backup do admin', () => {
  let E: Awaited<ReturnType<typeof env>>, ADM: any, A: any, gz: Buffer;
  before(async () => {
    E = await env();
    ADM = await E.signupShop('bk-admin', 'bk-admin@teste.com.br');
    await E.db.system((q) => q.exec("update users set is_platform_admin = true where email = 'bk-admin@teste.com.br'"));
    A = await E.signupShop('bk-loja');
    await E.req('/app/s/bk-loja/pagina/publicar', { cookie: A.cookie, form: {} });
    const fd = new FormData(); fd.set('kind', 'logo'); fd.set('file', new File([PNG], 'l.png', { type: 'image/png' }));
    await E.app.request('/app/s/bk-loja/pagina/imagem', { method: 'POST', body: fd, headers: { host: 'localhost', cookie: A.cookie } });
    const s = (await E.req('/b/bk-loja')).text.match(/name="s" value="([0-9a-f-]{36})"/)![1];
    await E.req('/b/bk-loja/reservar', { form: { s: [s], p: 'any', t: localToUtc(THU, 10 * 60, 'America/Sao_Paulo').toISOString(), name: 'Cliente Backup', phone: '88999993333', website: '' } });
  });
  after(() => E.db.close());

  test('só administrador baixa', async () => {
    assert.equal((await E.req('/admin/backup', { cookie: A.cookie, form: { senha: 'senha-do-backup-1', confirmar: 'senha-do-backup-1' } })).status, 404);
  });

  test('sem senha forte não baixa; com senha baixa trancado (sem dados legíveis) e só abre com a senha certa', async () => {
    assert.equal((await E.req('/admin/backup', { cookie: ADM.cookie, form: { senha: 'curta', confirmar: 'curta' } })).status, 422);
    assert.equal((await E.req('/admin/backup', { cookie: ADM.cookie, form: { senha: 'senha-do-backup-1', confirmar: 'outra-senha-xyz' } })).status, 422);
    const r = await E.app.request('/admin/backup', { method: 'POST', headers: { host: 'localhost', cookie: ADM.cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'senha=senha-do-backup-1&confirmar=senha-do-backup-1' });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-disposition')!, /attachment; filename="cadeira-backup-.*\.trancado"/);
    const enc = Buffer.from(await r.arrayBuffer());
    assert.equal(enc.subarray(0, 12).toString(), 'CADEIRA-ENC1');
    assert.ok(!enc.includes(Buffer.from('bk-loja')) && !enc.includes(Buffer.from('scrypt$')), 'nada legível no arquivo');
    assert.throws(() => decryptBackup(enc, 'senha-errada-123'), /Senha do backup errada/);
    gz = decryptBackup(enc, 'senha-do-backup-1');
    const dump = JSON.parse(gunzipSync(gz).toString());
    assert.ok(dump.tables.shops.length >= 2 && dump.tables.bookings.length === 1 && dump.tables.shop_images.length === 1);
    assert.equal((await E.db.system((q) => q.all("select 1 from audit_log where action = 'admin.backup_downloaded'"))).length, 1);
  });

  test('restaura num banco novo com os mesmos dados; recusa banco com dados', async () => {
    const fresh = await openDb();
    try {
      await importAll(fresh, gz);
      const c = await fresh.system((q) => q.one(`select (select count(*) from shops)::int shops, (select count(*) from bookings)::int bookings,
        (select octet_length(bytes) from shop_images limit 1) logo, (select count(*) from users where is_platform_admin)::int admins`));
      assert.deepEqual(c, { shops: 2, bookings: 1, logo: PNG.length, admins: 1 });
      // auditoria continua numerando depois do restaurado
      await fresh.system((q) => q.exec("insert into audit_log (action) values ('teste')"));
      await assert.rejects(importAll(fresh, gz), /já tem dados/);
    } finally { await fresh.close(); }
  });

  test('backup de versão anterior (sem colunas novas) restaura com os valores padrão', async () => {
    const dump = JSON.parse(gunzipSync(gz).toString());
    for (const s of dump.tables.shops) delete s.published; // coluna que "ainda não existia"
    const fresh = await openDb();
    try {
      await importAll(fresh, gzipSync(Buffer.from(JSON.stringify(dump))));
      assert.equal((await fresh.system((q) => q.one('select count(*)::int n from shops where published = false')))!.n, dump.tables.shops.length);
    } finally { await fresh.close(); }
  });
});
