// Liberação manual pelo admin (Pix recebido fora do sistema): registrar meses, trocar plano e suspender.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, NOW } from './helpers.ts';
import { publicShop } from '../src/domain/accounts.ts';

describe('acesso pelo admin', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any, ADM: any, id: string;
  const sub = () => E.db.system((q) => q.one('select * from saas_subscriptions where shop_id = $1', [id]));
  before(async () => {
    E = await env();
    ADM = await E.signupShop('dono-plat', 'dono-plat@teste.com.br');
    await E.db.system((q) => q.exec("update users set is_platform_admin = true where email = 'dono-plat@teste.com.br'"));
    A = await E.signupShop('cliente-pix');
    id = (await publicShop(E.db, 'cliente-pix'))!.id;
  });
  after(() => E.db.close());

  test('quem não é admin não registra nada', async () => {
    assert.equal((await E.req(`/admin/barbearias/${id}/pix`, { cookie: A.cookie, form: { plan: 'solo', months: '1', amount: '29,90' } })).status, 404);
  });

  test('Pix de 1 mês ativa o plano; outro Pix soma a partir do fim do período', async () => {
    const page = await E.req(`/admin/barbearias/${id}`, { cookie: ADM.cookie });
    assert.match(page.text, /Registrar Pix e liberar/);
    let r = await E.req(`/admin/barbearias/${id}/pix`, { cookie: ADM.cookie, form: { plan: 'solo', months: '1', amount: '29,90' } });
    assert.equal(r.status, 303);
    let s = await sub();
    assert.equal(s!.status, 'active'); assert.equal(s!.plan_id, 'solo');
    const end1 = new Date(s!.current_period_end).getTime();
    assert.ok(end1 > NOW.getTime() + 27 * 86400_000 && end1 < NOW.getTime() + 32 * 86400_000);
    r = await E.req(`/admin/barbearias/${id}/pix`, { cookie: ADM.cookie, form: { plan: 'solo', months: '2', amount: '59,80' } });
    s = await sub();
    assert.ok(new Date(s!.current_period_end).getTime() > end1 + 55 * 86400_000, 'soma os meses');
    const pays = await E.db.system((q) => q.all("select kind, amount_cents, status from saas_payments where shop_id = $1 order by created_at", [id]));
    assert.deepEqual(pays.map((p) => [p.kind, p.amount_cents, p.status]), [['first', 2990, 'confirmed'], ['renewal', 5980, 'confirmed']]);
    assert.equal((await E.req('/app/s/cliente-pix', { cookie: A.cookie })).status, 200);
  });

  test('valor vazio e plano inexistente são recusados', async () => {
    const a = await E.req(`/admin/barbearias/${id}/pix`, { cookie: ADM.cookie, form: { plan: 'solo', months: '1', amount: '' } });
    assert.equal(a.status, 422);
    const b = await E.req(`/admin/barbearias/${id}/pix`, { cookie: ADM.cookie, form: { plan: 'nao-existe', months: '1', amount: '10,00' } });
    assert.equal(b.status, 422);
  });

  test('trocar plano sem cobrar e suspender o acesso', async () => {
    await E.req(`/admin/barbearias/${id}/plano`, { cookie: ADM.cookie, form: { plan: 'profissional' } });
    assert.equal((await sub())!.plan_id, 'profissional');
    assert.equal((await E.req(`/admin/barbearias/${id}/suspender`, { cookie: ADM.cookie, form: {} })).status, 422);
    await E.req(`/admin/barbearias/${id}/suspender`, { cookie: ADM.cookie, form: { confirmar: '1' } });
    assert.equal((await sub())!.status, 'expired');
    const panel = await E.req('/app/s/cliente-pix', { cookie: A.cookie });
    assert.match(panel.text, /suspensa/i);
    // volta com um Pix novo
    await E.req(`/admin/barbearias/${id}/pix`, { cookie: ADM.cookie, form: { plan: 'solo', months: '1', amount: '29,90' } });
    assert.equal((await sub())!.status, 'active');
  });
});
