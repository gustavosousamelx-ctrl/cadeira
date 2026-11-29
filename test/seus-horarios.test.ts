// "Seus horários": o celular de quem marcou lembra a reserva e mostra no topo da página, sem conta nem senha.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, THU } from './helpers.ts';
import { localToUtc } from '../src/lib/core.ts';

describe('seus horários', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any;
  before(async () => { E = await env(); A = await E.signupShop('seus'); await E.req('/app/s/seus/pagina/publicar', { cookie: A.cookie, form: {} }); });
  after(() => E.db.close());

  test('depois de marcar, a página mostra o horário só para este aparelho; cancelado some', async () => {
    const s = (await E.req('/b/seus')).text.match(/name="s" value="([0-9a-f-]{36})"/)![1];
    const r = await E.req('/b/seus/reservar', { form: { s: [s], p: 'any', t: localToUtc(THU, 10 * 60, 'America/Sao_Paulo').toISOString(), name: 'Ana Cliente', phone: '88999995555', website: '' } });
    const view = await E.req(r.location);
    const ck = view.cookies.find((x) => x.startsWith('r_seus='));
    assert.ok(ck, 'guarda a reserva no aparelho');
    assert.match(ck!, /HttpOnly/i); assert.match(ck!, /Path=\/b\/seus/);
    const cookie = ck!.split(';')[0];
    const page = await E.req('/b/seus', { cookie });
    assert.match(page.text, /Seus horários/);
    assert.match(page.text, /Ver, remarcar ou cancelar/);
    assert.equal(page.res.headers.get('cache-control'), 'private, no-store');
    // outro aparelho (sem o cookie) não vê nada
    assert.doesNotMatch((await E.req('/b/seus')).text, /Seus horários/);
    // cancelou: some da lista e o aparelho esquece
    const token = r.location.match(/reserva\/([^?]+)/)![1];
    await E.req(`/b/seus/reserva/${token}/cancelar`, { form: {} });
    const after = await E.req('/b/seus', { cookie });
    assert.doesNotMatch(after.text, /Seus horários/);
    assert.ok(after.cookies.some((x) => x.startsWith('r_seus=;') || /r_seus=.*Max-Age=0/i.test(x)), 'limpa o aparelho');
    // cookie adulterado não quebra nem mostra nada
    assert.equal((await E.req('/b/seus', { cookie: 'r_seus=xxxxxxxxxxxxxxxxxxxxxxx.<script>' })).status, 200);
  });
});
