// Falhas comuns de sistemas feitos com IA (lista de um vídeo do TikTok), conferidas no Cadeira com dados fictícios.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, THU } from './helpers.ts';
import { localToUtc } from '../src/lib/core.ts';

describe('falhas comuns: o Cadeira não cai nelas', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any;
  before(async () => { E = await env(); A = await E.signupShop('video'); await E.req('/app/s/video/pagina/publicar', { cookie: A.cookie, form: {} }); });
  after(() => E.db.close());

  test('1. /admin escondido para quem não é admin', async () => {
    for (const p of ['/admin', '/admin/barbearias', '/admin/backup']) assert.equal((await E.req(p, { cookie: A.cookie })).status, 404, p);
  });

  test('9. mandar "role: admin" no cadastro não vira admin', async () => {
    await E.req('/criar-conta', { form: { name: 'Esperto', email: 'esperto@teste.com.br', password: 'senha-forte-123', shopName: 'Esperto', slug: 'esperto', role: 'admin', is_platform_admin: 'true' } });
    const u = await E.db.system((q) => q.one("select is_platform_admin from users where email = 'esperto@teste.com.br'"));
    assert.equal(u!.is_platform_admin, false);
  });

  test('4. preço e duração mandados pelo navegador são ignorados', async () => {
    const s = (await E.req('/b/video')).text.match(/name="s" value="([0-9a-f-]{36})"/)![1];
    await E.req('/b/video/reservar', { form: { s: [s], p: 'any', t: localToUtc(THU, 10 * 60, 'America/Sao_Paulo').toISOString(), name: 'Cliente Preço', phone: '88999992222', website: '', price: '1', price_cents: '1', duration: '5' } });
    const b = await E.db.system((q) => q.one("select b.price_cents, b.duration_min, sv.price_cents real, sv.duration_min real_d from bookings b join booking_items i on i.booking_id = b.id join services sv on sv.name = i.name and sv.shop_id = b.shop_id limit 1"));
    assert.equal(b!.price_cents, b!.real); assert.equal(b!.duration_min, b!.real_d);
  });

  test('6. sem provedor de pagamento, não existe rota de "pagamento aprovado" para forjar', async () => {
    for (const p of ['/sandbox/pagar/x', '/webhooks/asaas', '/api/pix/webhook']) assert.notEqual((await E.req(p, { form: { status: 'pago' } })).status, 200, p);
  });

  test('11. nenhum segredo nas páginas e scripts públicos', async () => {
    for (const p of ['/', '/b/video', '/static/forms.js', '/static/panel.js']) assert.doesNotMatch((await E.req(p)).text, /DATABASE_URL|APP_SECRET|postgres(ql)?:\/\/|sk_live|re_[A-Za-z0-9]{20}/, p);
  });

  test('10. código de 6 dígitos não dá para chutar sem limite', async () => {
    const adm = await E.signupShop('video-adm', 'video-adm@teste.com.br');
    await E.db.system((q) => q.exec("update users set is_platform_admin = true where email = 'video-adm@teste.com.br'"));
    await E.req('/admin/seguranca/comecar', { cookie: adm.cookie, form: {} });
    let blocked = false;
    for (let i = 0; i < 15 && !blocked; i++) { const r = await E.req('/admin/seguranca/ativar', { cookie: adm.cookie, form: { code: String(100000 + i) } }); const f = r.cookies.find((c) => c.startsWith('f=') && !c.startsWith('f=;')); const msg = f ? Buffer.from(decodeURIComponent(f.split(';')[0].slice(2)), 'base64url').toString() : ''; if (r.status === 429 || /Muitas tentativas/.test(msg)) blocked = true; }
    assert.ok(blocked, 'limite de tentativas');
  });
});
