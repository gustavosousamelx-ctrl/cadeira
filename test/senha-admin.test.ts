// Senha nova pelo admin (o site ainda não manda e-mail): só administrador, senha sorteada, a antiga e as sessões caem.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env } from './helpers.ts';
import { publicShop } from '../src/domain/accounts.ts';

describe('senha nova pelo admin', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any, ADM: any, shopId: string, userId: string;
  before(async () => {
    E = await env();
    ADM = await E.signupShop('chefe', 'chefe@teste.com.br');
    await E.db.system((q) => q.exec("update users set is_platform_admin = true where email = 'chefe@teste.com.br'"));
    A = await E.signupShop('esqueceu', 'esqueceu@teste.com.br');
    shopId = (await publicShop(E.db, 'esqueceu'))!.id;
    userId = (await E.db.system((q) => q.one("select id from users where email = 'esqueceu@teste.com.br'")))!.id;
  });
  after(() => E.db.close());

  test('quem não é admin não acessa', async () => {
    const r = await E.req(`/admin/barbearias/${shopId}/senha`, { cookie: A.cookie, form: { user: userId } });
    assert.equal(r.status, 404);
  });

  test('admin cria senha nova: aparece uma vez, a nova entra, a antiga e a sessão aberta caem', async () => {
    const page = await E.req(`/admin/barbearias/${shopId}`, { cookie: ADM.cookie });
    assert.match(page.text, /Criar senha nova/);
    assert.equal((await E.req(`/admin/barbearias/${shopId}/senha`, { cookie: ADM.cookie, form: { user: userId } })).status, 422);
    const r = await E.req(`/admin/barbearias/${shopId}/senha`, { cookie: ADM.cookie, form: { confirmar: '1', user: userId } });
    assert.equal(r.status, 200);
    assert.equal(r.res.headers.get('cache-control'), 'no-store');
    const pw = r.text.match(/<code>([a-z2-9-]{14})<\/code>/)![1];
    assert.match(r.text, /Mandar pelo WhatsApp/);
    // sessão antiga caiu
    const old = await E.req('/app/s/esqueceu', { cookie: A.cookie });
    assert.ok([302, 303].includes(old.status), 'sessão antiga redireciona para o login');
    // senha antiga não entra; a nova entra
    assert.equal((await E.req('/entrar', { form: { email: 'esqueceu@teste.com.br', password: 'senha-forte-123' } })).cookies.some((c) => c.startsWith('sid=') && !c.startsWith('sid=;')), false);
    const sid = await E.loginAs('esqueceu@teste.com.br', pw);
    assert.equal((await E.req('/app/s/esqueceu', { cookie: sid })).status, 200);
    const log = await E.db.system((q) => q.all("select 1 from audit_log where action = 'admin.password_set'"));
    assert.equal(log.length, 1);
  });

  test('pessoa de outro negócio ou id inválido: 404', async () => {
    const other = (await E.db.system((q) => q.one("select id from users where email = 'chefe@teste.com.br'")))!.id;
    assert.equal((await E.req(`/admin/barbearias/${shopId}/senha`, { cookie: ADM.cookie, form: { confirmar: '1', user: other } })).status, 404);
    assert.equal((await E.req(`/admin/barbearias/${shopId}/senha`, { cookie: ADM.cookie, form: { confirmar: '1', user: 'x' } })).status, 404);
  });
});
