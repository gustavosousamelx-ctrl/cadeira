import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDate } from '../src/lib/core.ts';
import { availabilityRange } from '../src/domain/booking.ts';
import { env } from './helpers.ts';

test('datas do calendário respeitam os dias do mês', () => {
  assert.equal(isDate('2028-02-29'), true);
  assert.equal(isDate('2027-02-29'), false);
  assert.equal(isDate('2026-04-31'), false);
});

test('seleção de profissional inválida recebe erro de formulário', async () => {
  const e = await env();
  try {
    const { slug } = await e.signupShop('validacao');
    const { publicShop } = await import('../src/domain/accounts.ts');
    const shop = (await publicShop(e.db, slug))!;
    await assert.rejects(e.db.tenant(shop.id, q => availabilityRange(q, shop, {
      from: '2026-12-04', days: 1, serviceIds: [], professionalId: 'invalido', fixedDuration: 30
    })), { status: 422 });
  } finally { await e.db.close(); }
});

test('formulários aceitam origem local e recusam origens opacas ou inválidas', async () => {
  const e = await env();
  try {
    for (const origin of ['null', 'invalida', 'https://localhost']) {
      assert.equal((await e.req('/sair', { form: {}, headers: { origin } })).status, 403);
    }
    assert.equal((await e.req('/sair', { form: {}, headers: { origin: 'http://localhost' } })).status, 303);
  } finally { await e.db.close(); }
});
