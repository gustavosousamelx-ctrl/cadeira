// A página da reserva usa Referrer-Policy no-referrer: o navegador manda "Origin: null" ao cancelar/remarcar.
// Isso só passa quando o navegador confirma que veio do mesmo site; de outro site, continua bloqueado.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, THU } from './helpers.ts';
import { localToUtc } from '../src/lib/core.ts';

describe('origem null da página da reserva', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any, token = '';
  before(async () => {
    E = await env(); A = await E.signupShop('orig'); await E.req('/app/s/orig/pagina/publicar', { cookie: A.cookie, form: {} });
    const s = (await E.req('/b/orig')).text.match(/name="s" value="([0-9a-f-]{36})"/)![1];
    const r = await E.req('/b/orig/reservar', { form: { s: [s], p: 'any', t: localToUtc(THU, 10 * 60, 'America/Sao_Paulo').toISOString(), name: 'Cliente Orig', phone: '88999991111', website: '' } });
    token = r.location.match(/reserva\/([^?]+)/)![1];
  });
  after(() => E.db.close());
  test('null vindo de outro site ou sem confirmação do navegador: bloqueado', async () => {
    assert.equal((await E.req(`/b/orig/reserva/${token}/cancelar`, { form: {}, headers: { origin: 'null', 'sec-fetch-site': 'cross-site' } })).status, 403);
    assert.equal((await E.req(`/b/orig/reserva/${token}/cancelar`, { form: {}, headers: { origin: 'null' } })).status, 403);
    assert.equal((await E.req(`/b/orig/reserva/${token}/cancelar`, { form: {}, headers: { origin: 'https://site-malicioso.com', 'sec-fetch-site': 'same-origin' } })).status, 403);
  });
  test('null do próprio site (como o Chrome manda): o cliente consegue cancelar', async () => {
    const r = await E.req(`/b/orig/reserva/${token}/cancelar`, { form: {}, headers: { origin: 'null', 'sec-fetch-site': 'same-origin' } });
    assert.equal(r.status, 303); assert.match(r.location, /cancelado=1/);
  });
});
