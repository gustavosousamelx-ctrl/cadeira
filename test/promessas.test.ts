// O que o site promete precisa bater com o que existe: sem funções "em breve" nos planos,
// termos e privacidade descrevendo o pagamento por Pix e prazos de guarda concretos.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env } from './helpers.ts';

describe('promessas comerciais e termos', () => {
  let E: Awaited<ReturnType<typeof env>>;
  before(async () => { E = await env(); });
  after(() => E.db.close());

  test('planos não anunciam funções que ainda não existem', async () => {
    const plans = await E.db.system((q) => q.all('select id, features from plans'));
    for (const p of plans) for (const f of ['fidelidade', 'relatorios_avancados', 'multiusuario_avancado']) assert.ok(!(p.features as string[]).includes(f), `${p.id} anuncia ${f}`);
    for (const path of ['/', '/planos']) assert.doesNotMatch((await E.req(path)).text, /em breve/i, path);
  });

  test('termos e privacidade descrevem o pagamento por Pix e os prazos de guarda', async () => {
    const termos = (await E.req('/termos')).text, priv = (await E.req('/privacidade')).text;
    assert.match(termos, /paga por Pix/); assert.doesNotMatch(termos, /cobrada por um intermediador/);
    assert.match(priv, /6 meses/); assert.match(priv, /12 meses/); assert.doesNotMatch(priv, /processada por um intermediador/);
  });
});

describe('planos por barbeiro', () => {
  let E: Awaited<ReturnType<typeof env>>;
  before(async () => { E = await env(); });
  after(() => E.db.close());
  test('Básico 44,90, Intermediário 54,90 e Completo 84,90 por barbeiro; Solo fora da vitrine', async () => {
    const p = await E.db.system((q) => q.all('select id, name, price_cents, per_professional, active, max_professionals from plans order by sort'));
    const byId = Object.fromEntries(p.map((x) => [x.id, x]));
    assert.deepEqual([byId.essencial.name, byId.essencial.price_cents, byId.essencial.per_professional], ['Básico', 4490, true]);
    assert.deepEqual([byId.profissional.name, byId.profissional.price_cents], ['Intermediário', 5490]);
    assert.deepEqual([byId.gestao.name, byId.gestao.price_cents], ['Completo', 8490]);
    assert.equal(byId.solo.active, false);
    const page = (await E.req('/planos')).text;
    assert.match(page, /por barbeiro \/ mês/); assert.match(page, /44,90/);
  });
});

describe('cada plano libera só o que tem', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any, id: string;
  const plano = (p: string) => E.db.system((q) => q.exec('update saas_subscriptions set plan_id = $2 where shop_id = $1', [id, p]));
  before(async () => { E = await env(); A = await E.signupShop('loja-planos'); id = (await E.db.system((q) => q.one("select id from shops where slug = 'loja-planos'")))!.id; });
  after(() => E.db.close());
  test('Básico: sem caixa nem financeiro; Intermediário: caixa sem financeiro; Completo: tudo', async () => {
    await plano('essencial');
    const cx = await E.req('/app/s/loja-planos/caixa', { cookie: A.cookie });
    assert.equal(cx.status, 403); assert.match(cx.text, /faz parte do plano Intermediário/);
    assert.equal((await E.req('/app/s/loja-planos/caixa/comanda', { cookie: A.cookie })).location, '/app/s/loja-planos', 'atendido volta para o Hoje');
    assert.notEqual((await E.req('/app/s/loja-planos/caixa/fechar', { cookie: A.cookie, form: {} })).status, 303, 'ação bloqueada no servidor');
    assert.equal((await E.req('/app/s/loja-planos/financeiro', { cookie: A.cookie })).status, 403);
    assert.equal((await E.req('/app/s/loja-planos/agenda', { cookie: A.cookie })).status, 200, 'agenda continua');
    await plano('profissional');
    assert.equal((await E.req('/app/s/loja-planos/caixa', { cookie: A.cookie })).status, 200);
    // Intermediário tem comissão (prometido no site), não o financeiro completo: o link leva às comissões da equipe
    const fin = await E.req('/app/s/loja-planos/financeiro', { cookie: A.cookie });
    assert.equal(fin.status, 302); assert.equal(fin.location, '/app/s/loja-planos/comissoes');
    const com = await E.req('/app/s/loja-planos/comissoes', { cookie: A.cookie });
    assert.equal(com.status, 200); assert.match(com.text, /Comissões por profissional/); assert.match(com.text, /plano Completo/);
    await plano('gestao');
    assert.equal((await E.req('/app/s/loja-planos/financeiro', { cookie: A.cookie })).status, 200);
  });
});
