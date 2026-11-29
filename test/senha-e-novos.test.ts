// Trocar a própria senha no painel e o aviso de horário novo marcado pelo link.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, THU } from './helpers.ts';
import { localToUtc } from '../src/lib/core.ts';

describe('trocar senha e horários novos', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any;
  before(async () => { E = await env(); A = await E.signupShop('novos', 'novos@teste.com.br'); await E.req('/app/s/novos/pagina/publicar', { cookie: A.cookie, form: {} }); });
  after(() => E.db.close());

  test('trocar senha: confere a atual, exige as duas iguais, mantém esta sessão e derruba as outras', async () => {
    const other = await E.loginAs('novos@teste.com.br', 'senha-forte-123');
    assert.match((await E.req('/app/s/novos/menu', { cookie: A.cookie })).text, /Trocar minha senha/);
    const wrong = await E.req('/app/s/novos/senha', { cookie: A.cookie, form: { current: 'errada-123', password: 'nova-senha-456', confirm: 'nova-senha-456' } });
    assert.equal(wrong.location, '/app/s/novos/senha');
    const diff = await E.req('/app/s/novos/senha', { cookie: A.cookie, form: { current: 'senha-forte-123', password: 'nova-senha-456', confirm: 'outra-senha-789' } });
    assert.equal(diff.location, '/app/s/novos/senha');
    const ok = await E.req('/app/s/novos/senha', { cookie: A.cookie, form: { current: 'senha-forte-123', password: 'nova-senha-456', confirm: 'nova-senha-456' } });
    assert.equal(ok.location, '/app/s/novos/menu', ok.status + ' ' + ok.text.replace(/<[^>]+>/g, ' ').replace(/s+/g, ' ').slice(0, 300));
    assert.equal((await E.req('/app/s/novos', { cookie: A.cookie })).status, 200, 'esta sessão continua');
    assert.notEqual((await E.req('/app/s/novos', { cookie: other })).status, 200, 'outra sessão caiu');
    await E.loginAs('novos@teste.com.br', 'nova-senha-456');
  });

  test('horário marcado pelo link conta como novo até abrir o Hoje', async () => {
    assert.deepEqual(JSON.parse((await E.req('/app/s/novos/novos.json', { cookie: A.cookie })).text), { n: 0 });
    const s = (await E.req('/b/novos')).text.match(/name="s" value="([0-9a-f-]{36})"/)![1];
    await E.req('/b/novos/reservar', { form: { s: [s], p: 'any', t: localToUtc(THU, 11 * 60, 'America/Sao_Paulo').toISOString(), name: 'Bia Nova', phone: '88999994444', website: '' } });
    assert.deepEqual(JSON.parse((await E.req('/app/s/novos/novos.json', { cookie: A.cookie })).text), { n: 1 });
    const hoje = await E.req('/app/s/novos', { cookie: A.cookie });
    assert.match(hoje.text, /Bia Nova <span class="new-tag">Novo<\/span>/);
    assert.match(hoje.text, /data-novos="\/app\/s\/novos\/novos\.json"/);
    assert.deepEqual(JSON.parse((await E.req('/app/s/novos/novos.json', { cookie: A.cookie })).text), { n: 0 });
    assert.notEqual((await E.req('/app/s/novos/novos.json')).status, 200, 'sem login não responde');
  });
});
