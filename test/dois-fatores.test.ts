// Verificação em 2 etapas do admin: ativar com o código do app, exigir o código em cada sessão nova,
// aceitar código de recuperação uma vez, recusar código repetido e não afetar quem não é admin.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env } from './helpers.ts';
import { codeAt } from '../src/lib/totp.ts';

describe('verificação em 2 etapas (admin)', () => {
  let E: Awaited<ReturnType<typeof env>>, ADM: any, B: any, secret = '', codes: string[] = [];
  const now = (d = 0) => codeAt(secret, Math.floor(Date.now() / 30_000) + d);
  before(async () => {
    E = await env();
    ADM = await E.signupShop('plat', 'plat@teste.com.br');
    await E.db.system((q) => q.exec("update users set is_platform_admin = true where email = 'plat@teste.com.br'"));
    B = await E.signupShop('comum');
  });
  after(() => E.db.close());

  test('sem ativar, o admin abre e mostra o aviso para ativar', async () => {
    const r = await E.req('/admin', { cookie: ADM.cookie });
    assert.equal(r.status, 200); assert.match(r.text, /ative a verificação em 2 etapas/);
  });

  test('ativar: QR e chave, código errado recusado, código certo liga e mostra 8 códigos de recuperação', async () => {
    await E.req('/admin/seguranca/comecar', { cookie: ADM.cookie, form: {} });
    const page = await E.req('/admin/seguranca', { cookie: ADM.cookie });
    assert.match(page.text, /<svg/);
    secret = page.text.match(/<code class="key">([A-Z2-7]+)<\/code>/)![1];
    assert.equal((await E.req('/admin/seguranca/ativar', { cookie: ADM.cookie, form: { code: '000000' } })).location, '/admin/seguranca');
    const ok = await E.req('/admin/seguranca/ativar', { cookie: ADM.cookie, form: { code: now() } });
    assert.equal(ok.status, 200);
    codes = [...ok.text.match(/<pre class="codes">([\s\S]*?)<\/pre>/)![1].matchAll(/[a-z2-9]{5}-[a-z2-9]{5}/g)].map((m) => m[0]);
    assert.equal(codes.length, 8);
    assert.equal((await E.req('/admin', { cookie: ADM.cookie })).status, 200, 'esta sessão já está verificada');
  });

  test('sessão nova precisa do código; o mesmo código não vale de novo; recuperação vale uma vez', async () => {
    const s1 = await E.loginAs('plat@teste.com.br', 'senha-forte-123');
    const blocked = await E.req('/admin/barbearias', { cookie: s1 });
    assert.equal(blocked.status, 303); assert.equal(blocked.location, '/admin/verificar');
    assert.equal((await E.req('/admin/barbearias/00000000-0000-0000-0000-000000000000/pix', { cookie: s1, form: { plan: 'solo', months: '1', amount: '1' } })).location, '/admin/verificar', 'ações também bloqueadas');
    const c = now(1);
    await E.req('/admin/verificar', { cookie: s1, form: { code: c } });
    assert.equal((await E.req('/admin', { cookie: s1 })).status, 200);
    const s2 = await E.loginAs('plat@teste.com.br', 'senha-forte-123');
    assert.equal((await E.req('/admin/verificar', { cookie: s2, form: { code: c } })).location, '/admin/verificar', 'código repetido recusado');
    await E.req('/admin/verificar', { cookie: s2, form: { code: codes[0] } });
    assert.equal((await E.req('/admin', { cookie: s2 })).status, 200, 'código de recuperação entra');
    const s3 = await E.loginAs('plat@teste.com.br', 'senha-forte-123');
    await E.req('/admin/verificar', { cookie: s3, form: { code: codes[0] } });
    assert.equal((await E.req('/admin', { cookie: s3 })).location, '/admin/verificar', 'recuperação só vale uma vez');
  });

  test('quem não é admin continua sem acesso e o painel normal não pede código', async () => {
    assert.equal((await E.req('/admin', { cookie: B.cookie })).status, 404);
    assert.equal((await E.req('/admin/verificar', { cookie: B.cookie })).status, 404);
    assert.equal((await E.req('/app/s/comum', { cookie: B.cookie })).status, 200);
  });
});
