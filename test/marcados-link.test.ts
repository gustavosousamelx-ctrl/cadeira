// "Marcados pelo link" no Hoje: o dono vê o que o cliente marcou sozinho, com dia e hora.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, THU } from './helpers.ts';
import { localToUtc } from '../src/lib/core.ts';

describe('marcados pelo link', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any;
  before(async () => { E = await env(); A = await E.signupShop('marcados'); await E.req('/app/s/marcados/pagina/publicar', { cookie: A.cookie, form: {} }); });
  after(() => E.db.close());

  test('reserva feita na página aparece no Hoje e a agenda mostra o término e a origem', async () => {
    const page = await E.req('/b/marcados');
    const s = page.text.match(/name="s" value="([0-9a-f-]{36})"/)![1];
    const r = await E.req('/b/marcados/reservar', { form: { s: [s], p: 'any', t: localToUtc(THU, 9 * 60 + 30, 'America/Sao_Paulo').toISOString(), name: 'Cliente Link', phone: '88999991234', website: '' } });
    assert.ok([200, 303].includes(r.status), 'reserva: ' + r.status + r.text.slice(0, 200));
    // logo depois de marcar: botão para guardar o horário e o link no próprio WhatsApp
    const done = await E.req(r.location);
    assert.match(done.text, /Guardar no meu WhatsApp/);
    assert.ok(done.text.includes('href="https://wa.me/5588999991234?text='), 'link do WhatsApp do próprio cliente');
    assert.match(done.text, /wa\.me\/5588999991234\?text=[^"]*reserva/);
    const waText = decodeURIComponent(done.text.split('wa.me/5588999991234?text=')[1].split('"')[0]);
    assert.ok(waText.includes('Para ver, remarcar ou cancelar: http'), 'link da reserva na mensagem');
    assert.ok(/Para marcar de novo: http\S*\/b\/marcados$/m.test(waText), 'link da barbearia na mensagem: ' + waText);
    const later = await E.req(r.location.split('?')[0]);
    assert.doesNotMatch(later.text, /Guardar no meu WhatsApp/);
    const hoje = await E.req('/app/s/marcados', { cookie: A.cookie });
    assert.match(hoje.text, /Marcados pelo link/);
    assert.match(hoje.text, /Cliente Link/);
    const ag = await E.req(`/app/s/marcados/agenda?date=${THU}`, { cookie: A.cookie });
    assert.match(ag.text, /até \d\d:\d\d/);
    assert.match(ag.text, /pelo link/);
  });
});
