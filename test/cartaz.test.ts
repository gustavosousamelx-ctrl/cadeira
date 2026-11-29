// Cartaz com QR Code: só para quem cuida da página, com o link certo e sem depender de serviço externo.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env } from './helpers.ts';

describe('cartaz com QR Code', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any;
  before(async () => { E = await env(); A = await E.signupShop('cartaz'); });
  after(() => E.db.close());

  test('painel mostra o botão e o cartaz traz nome, QR e endereço', async () => {
    const page = await E.req('/app/s/cartaz/pagina', { cookie: A.cookie });
    assert.match(page.text, /href="\/app\/s\/cartaz\/pagina\/cartaz"/);
    const r = await E.req('/app/s/cartaz/pagina/cartaz', { cookie: A.cookie });
    assert.equal(r.status, 200);
    assert.match(r.text, /Barbearia cartaz/);
    assert.match(r.text, /<svg[^>]*viewBox/);
    assert.match(r.text, /\/b\/cartaz/);
    assert.doesNotMatch(r.text, /<script>/);
  });

  test('sem login não abre', async () => {
    const r = await E.req('/app/s/cartaz/pagina/cartaz');
    assert.notEqual(r.status, 200);
  });
});
