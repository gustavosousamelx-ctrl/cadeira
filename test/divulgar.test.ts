// Divulgar o link de agendamento e pedir avaliação no Google pelo WhatsApp depois do atendimento.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, THU, NOW, firstIds, shopRow } from './helpers.ts';
import { clock, localToUtc } from '../src/lib/core.ts';

const T = (d: string, hm: string) => localToUtc(d, Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)), 'America/Sao_Paulo');
const PAGE = { name: 'Barbearia divulga', description: '', address: 'Rua C', phone: '', instagram: '', theme: 'salao:bordo', min_notice_min: '0', max_days_ahead: '30', cancel_until_min: '0', slot_step_min: '15' };

describe('divulgar o link e pedir avaliação', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any, B: any, ids: any, bookingId = '';
  before(async () => {
    E = await env(); A = await E.signupShop('divulga'); B = await E.signupShop('outra');
    await E.req('/app/s/divulga/pagina', { cookie: A.cookie, form: PAGE });
    ids = await firstIds(E.db, (await shopRow(E.db, 'divulga')).id);
    const mk = await E.req('/app/s/divulga/novo', { cookie: A.cookie, form: { s: [ids.services[0].id], p: ids.pros[0].id, startsAt: T(THU, '10:00').toISOString(), name: 'Joana Cliente', phone: '(11) 96666-5555' } });
    assert.equal(mk.status, 303, mk.text.slice(0, 300));
    bookingId = /\/reserva\/([0-9a-f-]{36})/.exec(mk.location)![1];
  });
  after(() => { clock.now = () => NOW; return E.db.close(); });

  test('Página pública mostra o guia com o link absoluto e o botão de copiar', async () => {
    const r = await E.req('/app/s/divulga/pagina', { cookie: A.cookie });
    assert.equal(r.status, 200);
    assert.match(r.text, /id="divulgar"/); assert.match(r.text, /Divulgar seu link/);
    assert.match(r.text, /value="http:\/\/localhost\/b\/divulga" readonly/);
    assert.match(r.text, /data-copy="bl"/);
    assert.match(r.text, /Instagram:/); assert.match(r.text, /Links de agendamento/); assert.match(r.text, /WhatsApp Business:/);
    assert.doesNotMatch(r.text, /<script>/);
    const ob = await E.req('/app/s/divulga/comecar?passo=5', { cookie: A.cookie });
    assert.match(ob.text, /\/app\/s\/divulga\/pagina#divulgar/);
  });

  test('link de avaliação: aceita links do Google e recusa o resto', async () => {
    for (const bad of ['http://g.page/r/abc', 'https://evil.com/g.page/r/abc', 'https://google.com.evil.com/x', 'javascript:alert(1)', 'g.page/r/abc', 'https://g.page/r/' + 'a'.repeat(300)]) {
      const r = await E.req('/app/s/divulga/pagina', { cookie: A.cookie, form: { ...PAGE, review_url: bad } });
      assert.equal(r.status, 422, bad); assert.match(r.text, /Link de avaliação inválido/);
    }
    assert.equal((await shopRow(E.db, 'divulga')).review_url, '');
    for (const ok of ['https://search.google.com/local/writereview?placeid=X', 'https://maps.app.goo.gl/abc', 'https://www.google.com/maps/place/x', 'https://g.page/r/CaBcD/review']) {
      const r = await E.req('/app/s/divulga/pagina', { cookie: A.cookie, form: { ...PAGE, review_url: ok } });
      assert.equal(r.status, 303, ok);
      assert.equal((await shopRow(E.db, 'divulga')).review_url, ok);
    }
    // passo da aparência (sem o campo) não apaga o link; campo vazio apaga
    await E.req('/app/s/divulga/pagina', { cookie: A.cookie, form: PAGE });
    assert.equal((await shopRow(E.db, 'divulga')).review_url, 'https://g.page/r/CaBcD/review');
    await E.req('/app/s/divulga/pagina', { cookie: A.cookie, form: { ...PAGE, review_url: '' } });
    assert.equal((await shopRow(E.db, 'divulga')).review_url, '');
  });

  test('sem link: reserva passada mostra a dica para quem cuida da página', async () => {
    clock.now = () => T(THU, '11:00');
    const r = await E.req(`/app/s/divulga/reserva/${bookingId}`, { cookie: A.cookie });
    assert.doesNotMatch(r.text, /Pedir avaliação no WhatsApp/);
    assert.match(r.text, /Cadastre o link em Página pública/);
    clock.now = () => NOW;
  });

  test('botão só aparece depois do horário e com o link cadastrado', async () => {
    await E.req('/app/s/divulga/pagina', { cookie: A.cookie, form: { ...PAGE, review_url: 'https://g.page/r/CaBcD/review' } });
    const before = await E.req(`/app/s/divulga/reserva/${bookingId}`, { cookie: A.cookie });
    assert.doesNotMatch(before.text, /Pedir avaliação no WhatsApp/);
    assert.doesNotMatch(before.text, /Cadastre o link em Página pública/);
    const early = await E.req(`/app/s/divulga/reserva/${bookingId}/avaliacao`, { cookie: A.cookie, form: {} });
    assert.equal(early.status, 422);
    clock.now = () => T(THU, '11:00');
    const past = await E.req(`/app/s/divulga/reserva/${bookingId}`, { cookie: A.cookie });
    assert.match(past.text, new RegExp(`action="/app/s/divulga/reserva/${bookingId}/avaliacao"`));
    assert.match(past.text, /Pedir avaliação no WhatsApp/);
  });

  test('POST abre o wa.me com o texto codificado e registra o pedido', async () => {
    clock.now = () => T(THU, '11:00');
    const r = await E.req(`/app/s/divulga/reserva/${bookingId}/avaliacao`, { cookie: A.cookie, form: {} });
    assert.equal(r.status, 303);
    assert.ok(r.location.startsWith('https://wa.me/5511966665555?text='), r.location);
    const text = 'Oi, Joana! Obrigado pela visita na Barbearia divulga. Se puder, deixa sua avaliação aqui, ajuda muito: https://g.page/r/CaBcD/review';
    assert.equal(r.location, `https://wa.me/5511966665555?text=${encodeURIComponent(text)}`);
    const shop = await shopRow(E.db, 'divulga');
    const log = await E.db.system((q) => q.all(`select entity_id from audit_log where shop_id = $1 and action = 'booking.review_requested'`, [shop.id]));
    assert.deepEqual(log.map((l) => l.entity_id), [bookingId]);
  });

  test('outra loja não usa a rota', async () => {
    clock.now = () => T(THU, '11:00');
    const cross = await E.req(`/app/s/divulga/reserva/${bookingId}/avaliacao`, { cookie: B.cookie, form: {} });
    assert.ok([403, 404].includes(cross.status), String(cross.status));
    assert.doesNotMatch(cross.location, /wa\.me/);
    await E.req('/app/s/outra/pagina', { cookie: B.cookie, form: { ...PAGE, name: 'Barbearia outra', review_url: 'https://g.page/r/outra' } });
    const own = await E.req(`/app/s/outra/reserva/${bookingId}/avaliacao`, { cookie: B.cookie, form: {} });
    assert.equal(own.status, 404);
  });
});
