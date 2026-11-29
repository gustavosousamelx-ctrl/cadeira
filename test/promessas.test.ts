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
