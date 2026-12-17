// Registro manual de Pix da assinatura: dois toques não liberam dois meses, e o mês não pula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env, NOW } from './helpers.ts';
import { registerPixPayment } from '../src/domain/admin.ts';
import { publicShop } from '../src/domain/accounts.ts';
import { clock } from '../src/lib/core.ts';

test('Pix manual enviado duas vezes registra um pagamento só; 31/01 + 1 mês termina no fim de fevereiro', async () => {
  const E = await env();
  try {
    await E.signupShop('pixdup');
    const shop = (await publicShop(E.db, 'pixdup'))!;
    const admin: any = await E.db.system(async (q: any) => {
      await q.exec(`update users set is_platform_admin = true where email = 'pixdup@teste.com.br'`);
      return q.one(`select * from users where email = 'pixdup@teste.com.br'`);
    });
    const plan = ((await E.db.system((q: any) => q.one('select id from plans where active order by price_cents limit 1'))) as any).id;
    // assinatura vencida: o período novo começa no dia do registro
    await E.db.system((q: any) => q.exec('update saas_subscriptions set current_period_end = null where shop_id = $1', [shop.id]));
    clock.now = () => new Date('2027-01-31T15:00:00Z');
    const form = { plan, months: '1', amount: '29,90', requestKey: '6f1c2a40-0000-4000-8000-0000000000aa' };
    const a = await registerPixPayment(E.db, admin, shop.id, form);
    const b = await registerPixPayment(E.db, admin, shop.id, form);
    assert.equal(a.until.toISOString(), '2027-02-28T15:00:00.000Z');
    assert.equal(b.until.toISOString(), a.until.toISOString());
    const n = await E.db.system((q: any) => q.one(`select count(*)::int c, sum(amount_cents)::int v from saas_payments where shop_id = $1 and provider = 'pix_manual'`, [shop.id]));
    assert.deepEqual(n, { c: 1, v: 2990 });
    // formulário antigo reaproveitado para outro valor: não confirma calado
    await assert.rejects(registerPixPayment(E.db, admin, shop.id, { ...form, months: '2', amount: '89,80' }), /já foi usado para outro Pix/);
    // outro Pix de verdade (formulário novo) soma mais um mês a partir do fim pago
    const c = await registerPixPayment(E.db, admin, shop.id, { ...form, requestKey: '6f1c2a40-0000-4000-8000-0000000000ab' });
    assert.equal(c.until.toISOString(), '2027-03-28T15:00:00.000Z');
  } finally { clock.now = () => NOW; await E.db.close(); }
});
