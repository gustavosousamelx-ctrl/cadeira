// Caixa completo: sinal pago antes, troco inicial, despesa e sangria.
// Usa o "fechamento de sábado" da auditoria (valores fictícios) e confere cada número à mão.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, firstIds, THU, NOW, planosComLimite } from './helpers.ts';
import { createBooking } from '../src/domain/booking.ts';
import { contextFor, publicShop } from '../src/domain/accounts.ts';
import { clock, localToUtc } from '../src/lib/core.ts';

const T = (date: string, hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return localToUtc(date, h * 60 + m, 'America/Sao_Paulo'); };
const WED = '2026-12-02';
const flashOf = (r: any) => Buffer.from((r.cookies.find((c: string) => c.startsWith('f=')) ?? 'f=').split(';')[0].slice(2), 'base64url').toString();
const back = { referer: 'http://localhost/app/s/kappa/caixa' };

describe('caixa completo: sinal, troco, despesa e sangria', () => {
  let E: any, A: any, shop: any, ids: any, ctx: any, pro = '', barberCookie = '';
  const bk: Record<string, string> = {};
  const svc: Record<string, string> = {};
  before(async () => {
    E = await env(); await planosComLimite(E.db); A = await E.signupShop('kappa');
    shop = (await publicShop(E.db, 'kappa'))!; ids = await firstIds(E.db, shop.id); pro = ids.pros[0].id;
    await E.req(`/app/s/kappa/equipe/${pro}`, { cookie: A.cookie, form: { name: 'Dono kappa', title: '', commission: '40' } });
    // três serviços com os preços do caso: corte 50, combo 80, serviço 60
    await E.db.tenant(shop.id, async (q: any) => {
      const s = await q.all('select id from services order by sort limit 3');
      for (const [i, cents] of [[0, 5000], [1, 8000], [2, 6000]] as const) await q.exec('update services set price_cents = $2, duration_min = 30 where id = $1', [s[i]!.id, cents]);
      svc.corte = s[0].id; svc.combo = s[1].id; svc.servico = s[2].id;
    });
    await E.req('/app/s/kappa/equipe', { cookie: A.cookie, form: { name: 'Bia Navalha', title: '', commission: '40' } });
    const bia = (await firstIds(E.db, shop.id)).pros.find((p: any) => p.name === 'Bia Navalha')!.id;
    await E.req('/app/s/kappa/equipe/acesso', { cookie: A.cookie, form: { professionalId: bia, role: 'barber', name: 'Bia Navalha', email: 'bia@kappa.com', password: 'provisoria-123' } });
    barberCookie = await E.loginAs('bia@kappa.com', 'provisoria-123');
    const owner: any = await E.db.system((q: any) => q.one(`select id from users where email = 'kappa@teste.com.br'`));
    ctx = await contextFor(E.db, owner, 'kappa');
    const mk = async (k: string, service: string, at: string, name: string, phone: string) => {
      bk[k] = (await createBooking(E.db, shop, { serviceIds: [service], professionalId: pro, startsAt: T(THU, at).toISOString(), name, phone }, { kind: 'staff', ctx })).booking.id;
    };
    await mk('A', svc.corte, '09:00', 'Cliente A', '11900000001');
    await mk('B', svc.combo, '10:00', 'Cliente B', '11900000002');
    await mk('D', svc.servico, '11:00', 'Cliente D', '11900000004');
  });
  after(() => { clock.now = () => NOW; return E.db.close(); });

  test('sinal: entra no caixa do dia em que foi pago, com limite e permissões', async () => {
    const over = await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: bk.B, amount: '90', method: 'pix' }, headers: back });
    assert.match(flashOf(over), /não pode passar do valor do horário/);
    const ok = await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: bk.B, amount: '20,00', method: 'pix' } });
    assert.equal(ok.status, 303); assert.equal(ok.location, `/app/s/kappa/reserva/${bk.B}`); assert.match(flashOf(ok), /deposit/);
    // barbeira não registra sinal em horário de outro profissional
    const foreign = await E.req('/app/s/kappa/caixa/sinal', { cookie: barberCookie, form: { bookingId: bk.B, amount: '5', method: 'pix' } });
    assert.equal(foreign.status, 404);
    const page = await E.req(`/app/s/kappa/reserva/${bk.B}`, { cookie: A.cookie });
    assert.match(page.text, /Sinal/); assert.match(page.text, /Falta receber na comanda: <b>R\$\s?60,00/);
    assert.match(page.text, /Sinal de R\$\s?20,00 \(Pix\)/); // fica no histórico do horário
    const wed = await E.req(`/app/s/kappa/caixa?date=${WED}`, { cookie: A.cookie });
    assert.match(wed.text, /<h2>Sinais<\/h2>/); assert.match(wed.text, /Inclui R\$\s?20,00 de sinais/);
  });

  test('fechamento de sábado: realizado 215, recebido 195, gaveta 100, comissão 74', async () => {
    clock.now = () => T(THU, '18:00');
    // barbeira não mexe na gaveta
    assert.equal((await E.req('/app/s/kappa/caixa/movimento', { cookie: barberCookie, form: { kind: 'sangria', amount: '10' } })).status, 403);
    // abertura com R$ 100 (uma vez só)
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'abertura', amount: '100' } })), /cash_move/);
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'abertura', amount: '50' }, headers: back })), /troco inicial de hoje já foi lançado/);
    // A: corte 50 com desconto de 5, dinheiro
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: bk.A, discount: '5', method1: 'dinheiro' } })), /sale/);
    // B: combo 80 com sinal de 20 ontem: pagar 80 é recusado, pagar 60 no Pix fecha
    const wrong = await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: bk.B, method1: 'pix', amount1: '80' }, headers: back });
    assert.match(flashOf(wrong), /igual ao que falta receber/);
    const checkout = await E.req(`/app/s/kappa/caixa/comanda?booking=${bk.B}`, { cookie: A.cookie });
    assert.match(checkout.text, /Sinal já pago/); assert.match(checkout.text, /data-deposit="2000"/);
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: bk.B, method1: 'pix' } })), /sale/);
    // C: produto 30 no cartão (venda avulsa, sem comissão)
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { professionalId: pro, productName: ['Pomada', ''], productPrice: ['30', ''], method1: 'credito' } })), /sale/);
    // D: serviço 60, 40 no cartão + 20 em dinheiro
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: bk.D, method1: 'debito', method2: 'dinheiro', amount2: '20' } })), /sale/);
    // E: despesa 15 (precisa dizer o quê) e sangria 50
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'despesa', amount: '15' }, headers: back })), /Diga com o que foi o gasto/);
    await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'despesa', amount: '15', note: 'Água e café' } });
    await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'sangria', amount: '50', note: 'Guardado no cofre' } });
    // um lançamento errado pode ser desfeito antes de fechar
    await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'reforco', amount: '999' } });
    const wrongMove = await E.db.tenant(shop.id, (q: any) => q.one(`select id from cash_moves where kind = 'reforco'`));
    assert.match(flashOf(await E.req(`/app/s/kappa/caixa/movimento/${wrongMove.id}/desfazer`, { cookie: A.cookie, form: {} })), /cash_move_void/);

    // conferência independente, direto no banco
    const n = await E.db.tenant(shop.id, async (q: any) => ({
      realized: (await q.one(`select sum(total_cents)::int v from sales where status = 'paid'`)).v,
      commission: (await q.one(`select sum(i.commission_cents)::int v from sale_items i join sales s on s.id = i.sale_id where s.status = 'paid'`)).v,
      deposit: (await q.one(`select deposit_cents from sales where booking_id = $1`, [bk.B])).deposit_cents,
      paidToday: (await q.all(`select p.method, sum(p.amount_cents)::int v from sale_payments p join sales s on s.id = p.sale_id group by 1 order by 1`)),
    }));
    assert.equal(n.realized, 21500);
    assert.equal(n.commission, 7400); // 40% de (45 + 80 + 60); produto não entra
    assert.equal(n.deposit, 2000);
    assert.deepEqual(n.paidToday.map((r: any) => `${r.method}:${r.v}`), ['credito:3000', 'debito:4000', 'dinheiro:6500', 'pix:6000']);

    const day = await E.req(`/app/s/kappa/caixa?date=${THU}`, { cookie: A.cookie });
    assert.match(day.text, /Recebido no dia<\/span><b>R\$\s?195,00/);
    assert.match(day.text, /Dinheiro que deve ter na gaveta<\/b><\/dt><dd><b>R\$\s?100,00/);
    assert.match(day.text, /Retirada da gaveta \(guardar ou levar\)/); assert.match(day.text, /Água e café/);

    const close = await E.req('/app/s/kappa/caixa/fechar', { cookie: A.cookie, form: { day: THU, counted: '100,00', note: '' } });
    assert.match(flashOf(close), /cash_closed/);
    const c = await E.db.tenant(shop.id, (q: any) => q.one('select * from cash_closings where day = $1', [THU]));
    assert.equal(c.total_cents, 19500); assert.equal(c.expected_cash_cents, 10000); assert.equal(c.counted_cash_cents, 10000);
    assert.equal(c.opening_cents, 10000); assert.equal(c.moves_out_cents, 6500);
    assert.match((await E.req(`/app/s/kappa/caixa?date=${THU}`, { cookie: A.cookie })).text, /Bateu certinho/);
    // depois de fechado: nada entra nem sai da gaveta
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'despesa', amount: '5', note: 'Gelo' }, headers: back })), /já foi fechado/);
  });

  test('sinal não pode ser devolvido depois da comanda nem com o caixa do dia fechado', async () => {
    const dep = await E.db.tenant(shop.id, (q: any) => q.one('select id from booking_deposits where booking_id = $1', [bk.B]));
    const r = await E.req(`/app/s/kappa/caixa/sinal/${dep.id}/devolver`, { cookie: A.cookie, form: { bookingId: bk.B, reason: 'desistiu' }, headers: back });
    assert.match(flashOf(r), /comanda deste horário já foi fechada/);
    // o financeiro do mês conta o sinal na forma de pagamento (Pix 20 + 60)
    const fin = await E.req('/app/s/kappa/financeiro?mes=2026-12', { cookie: A.cookie });
    assert.match(fin.text, /Pix<\/span><i[^>]*><\/i><b>R\$\s?80,00/);
    assert.match(fin.text, /R\$\s?215,00/); // faturamento pelo valor cheio
  });

  test('sinal de horário cancelado pode ser devolvido enquanto o caixa do dia está aberto', async () => {
    clock.now = () => T(THU, '18:30');
    const extra = (await createBooking(E.db, shop, { serviceIds: [svc.corte], professionalId: pro, startsAt: localToUtc('2026-12-04', 600, 'America/Sao_Paulo').toISOString(), name: 'Cliente F', phone: '11900000006' }, { kind: 'staff', ctx })).booking.id;
    // o caixa de hoje (quinta) está fechado: não recebe sinal novo
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: extra, amount: '10', method: 'dinheiro' }, headers: back })), /caixa de hoje já foi fechado/);
    clock.now = () => T('2026-12-04', '08:00');
    await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: extra, amount: '10', method: 'dinheiro' } });
    await E.req(`/app/s/kappa/reserva/${extra}/status`, { cookie: A.cookie, form: { to: 'cancelled', note: 'imprevisto' } });
    const dep = await E.db.tenant(shop.id, (q: any) => q.one('select id from booking_deposits where booking_id = $1', [extra]));
    const r = await E.req(`/app/s/kappa/caixa/sinal/${dep.id}/devolver`, { cookie: A.cookie, form: { bookingId: extra, reason: 'cancelou' } });
    assert.match(flashOf(r), /deposit_void/);
    const day = await E.req('/app/s/kappa/caixa?date=2026-12-04', { cookie: A.cookie });
    assert.match(day.text, /Dinheiro que deve ter na gaveta<\/b><\/dt><dd><b>R\$\s?0,00/);
  });

  test('sinal de quem faltou fica com a casa e aparece explicado no financeiro', async () => {
    const nb = (await createBooking(E.db, shop, { serviceIds: [svc.corte], professionalId: pro, startsAt: localToUtc('2026-12-04', 900, 'America/Sao_Paulo').toISOString(), name: 'Cliente G', phone: '11900000007' }, { kind: 'staff', ctx })).booking.id;
    await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: nb, amount: '15', method: 'pix' } });
    clock.now = () => T('2026-12-04', '16:00');
    await E.req(`/app/s/kappa/reserva/${nb}/status`, { cookie: A.cookie, form: { to: 'no_show' } });
    const fin = await E.req('/app/s/kappa/financeiro?mes=2026-12', { cookie: A.cookie });
    assert.match(fin.text, /Inclui R\$\s?15,00 de sinais de horários cancelados ou faltas/);
  });

  test('devolver o sinal e fechar a comanda ao mesmo tempo: o sinal nunca é descontado depois de devolvido', async () => {
    clock.now = () => T('2026-12-04', '16:00');
    const nb = (await createBooking(E.db, shop, { serviceIds: [svc.corte], professionalId: pro, startsAt: T('2026-12-04', '16:15').toISOString(), name: 'Cliente H', phone: '11900000008' }, { kind: 'staff', ctx })).booking.id;
    await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: nb, amount: '20', method: 'pix' } });
    const dep = await E.db.tenant(shop.id, (q: any) => q.one('select id from booking_deposits where booking_id = $1', [nb]));
    await Promise.all([
      E.req(`/app/s/kappa/caixa/sinal/${dep.id}/devolver`, { cookie: A.cookie, form: { bookingId: nb, reason: 'desistiu' }, headers: back }),
      E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: nb, method1: 'dinheiro' }, headers: back }),
    ]);
    const r = await E.db.tenant(shop.id, (q: any) => q.one(`select (select status from booking_deposits where id = $1) dep, (select deposit_cents from sales where booking_id = $2 and status = 'paid') used`, [dep.id, nb]));
    if (r.used) assert.equal(r.dep, 'paid', 'sinal descontado na comanda não pode estar devolvido');
  });

  test('formulário enviado duas vezes não lança em dobro (sinal e gaveta)', async () => {
    clock.now = () => T('2026-12-04', '16:20');
    const nb = (await createBooking(E.db, shop, { serviceIds: [svc.corte], professionalId: pro, startsAt: T('2026-12-05', '10:00').toISOString(), name: 'Cliente I', phone: '11900000009' }, { kind: 'staff', ctx })).booking.id;
    const k1 = '6f1c2a40-0000-4000-8000-000000000001', k2 = '6f1c2a40-0000-4000-8000-000000000002';
    for (let i = 0; i < 2; i++) {
      await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: nb, amount: '30', method: 'pix', requestKey: k1 } });
      await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'sangria', amount: '40', requestKey: k2 } });
    }
    const n = await E.db.tenant(shop.id, async (q: any) => [(await q.one('select count(*)::int c from booking_deposits where booking_id = $1', [nb])).c, (await q.one(`select count(*)::int c from cash_moves where request_key = $1`, [k2])).c]);
    assert.deepEqual(n, [1, 1]);
    const page = await E.req(`/app/s/kappa/reserva/${nb}`, { cookie: A.cookie });
    assert.match(page.text, /name="requestKey" value="[0-9a-f-]{36}"/);
  });

  test('sinal em Pix devolvido depois do caixa do dia fechado: sai do Pix de hoje, não da gaveta, e o dia fechado não muda', async () => {
    clock.now = () => T('2026-12-04', '20:00');
    const dep = await E.db.tenant(shop.id, (q: any) => q.one(`select d.id, d.booking_id from booking_deposits d join bookings b on b.id = d.booking_id join customers c on c.id = b.customer_id where c.name = 'Cliente I'`));
    const before = await E.req('/app/s/kappa/caixa?date=2026-12-04', { cookie: A.cookie });
    const totalBefore = /Recebido no dia<\/span><b>([^<]+)</.exec(before.text)![1];
    const expected = /Dinheiro esperado na gaveta<\/span><b class="big-num">R\$\s?([\d.,]+)/.exec(before.text)![1];
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/fechar', { cookie: A.cookie, form: { day: '2026-12-04', counted: expected, note: '' } })), /cash_closed/);
    clock.now = () => T('2026-12-05', '09:00');
    await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'abertura', amount: '50' } });
    const r = await E.req(`/app/s/kappa/caixa/sinal/${dep.id}/devolver`, { cookie: A.cookie, form: { bookingId: dep.booking_id, reason: 'desistiu' } });
    assert.match(flashOf(r), /deposit_void/);
    const row = await E.db.tenant(shop.id, (q: any) => q.one('select status, refunded_at from booking_deposits where id = $1', [dep.id]));
    assert.equal(row.status, 'refunded'); assert.ok(row.refunded_at);
    // o dia fechado continua igual
    assert.match((await E.req('/app/s/kappa/caixa?date=2026-12-04', { cookie: A.cookie })).text, new RegExp('Recebido no dia</span><b>' + totalBefore.replace(/[$.]/g, (c) => '\\' + c)));
    // hoje: Pix −30, gaveta só com o troco
    const today = await E.req('/app/s/kappa/caixa?date=2026-12-05', { cookie: A.cookie });
    assert.match(today.text, /Devolução do sinal de 04\/12/);
    assert.match(today.text, /Dinheiro que deve ter na gaveta<\/b><\/dt><dd><b>R\$\s?50,00/);
    assert.match(today.text, /Saíram R\$\s?30,00 em devoluções de sinais/);
    // e o sinal não fica mais como "ficou com a casa", nem é descontado numa comanda
    assert.equal((await E.db.tenant(shop.id, (q: any) => q.one(`select coalesce(sum(amount_cents),0)::int v from booking_deposits where booking_id = $1 and status = 'paid'`, [dep.booking_id]))).v, 0);
  });

  test('revisão do ChatGPT: tela desatualizada, virada do dia, "1.000" e devolução de parte do sinal', async () => {
    clock.now = () => T('2026-12-05', '09:05');
    const mk = async (at: string, name: string, phone: string) => (await createBooking(E.db, shop, { serviceIds: [svc.corte], professionalId: pro, startsAt: T('2026-12-05', at).toISOString(), name, phone }, { kind: 'staff', ctx })).booking.id;
    // sinal devolvido em outro aparelho com a comanda aberta: o servidor não cobra calado o valor cheio
    const j = await mk('09:30', 'Cliente J', '11900000010');
    await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: j, amount: '20', method: 'pix' } });
    assert.match((await E.req(`/app/s/kappa/caixa/comanda?booking=${j}`, { cookie: A.cookie })).text, /name="expectedDeposit" value="2000"/);
    const dj = await E.db.tenant(shop.id, (q: any) => q.one('select id from booking_deposits where booking_id = $1', [j]));
    await E.req(`/app/s/kappa/caixa/sinal/${dj.id}/devolver`, { cookie: A.cookie, form: { bookingId: j } });
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: j, method1: 'dinheiro', expectedDeposit: '2000' }, headers: back })), /sinal deste horário mudou/);
    // fechamento com a gaveta mudada depois de contar
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/fechar', { cookie: A.cookie, form: { day: '2026-12-05', counted: '50', expected: '999', note: '' }, headers: back })), /Entrou ou saiu dinheiro da gaveta/);
    // formulário aberto antes da meia-noite e enviado depois
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'sangria', amount: '10', day: '2026-12-04' }, headers: back })), /O dia virou/);
    // "1.000" é mil reais
    await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'reforco', amount: '1.000', note: 'troco do banco' } });
    const ref = await E.db.tenant(shop.id, (q: any) => q.one(`select id, amount_cents from cash_moves where note = 'troco do banco'`));
    assert.equal(ref.amount_cents, 100000);
    await E.req(`/app/s/kappa/caixa/movimento/${ref.id}/desfazer`, { cookie: A.cookie, form: {} });
    // sinal de 50 e desconto de 10 na hora: devolve 10 do sinal e fecha a comanda de 40
    const k2 = await mk('11:00', 'Cliente K', '11900000011');
    await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: k2, amount: '50', method: 'dinheiro' } });
    clock.now = () => T('2026-12-05', '10:45');
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: k2, discount: '10', method1: 'dinheiro' }, headers: back })), /devolva R\$\s?10,00 do sinal/);
    const dk = await E.db.tenant(shop.id, (q: any) => q.one('select id from booking_deposits where booking_id = $1', [k2]));
    assert.match(flashOf(await E.req(`/app/s/kappa/caixa/sinal/${dk.id}/devolver`, { cookie: A.cookie, form: { bookingId: k2, amount: '10', reason: 'desconto' } })), /deposit_void/);
    const rows = await E.db.tenant(shop.id, (q: any) => q.all('select status, amount_cents from booking_deposits where booking_id = $1 order by amount_cents desc', [k2]));
    assert.deepEqual(rows.map((r: any) => r.status + ':' + r.amount_cents), ['paid:4000', 'void:1000']);
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: k2, discount: '10', method1: 'dinheiro', expectedDeposit: '4000' } })), /sale/);
    const sale = await E.db.tenant(shop.id, (q: any) => q.one('select total_cents, deposit_cents, (select coalesce(sum(amount_cents),0)::int from sale_payments where sale_id = sales.id) paid from sales where booking_id = $1', [k2]));
    assert.deepEqual(sale, { total_cents: 4000, deposit_cents: 4000, paid: 0 });
    // a gaveta de hoje: troco 50 + sinal 40 em dinheiro (os 10 devolvidos saíram)
    assert.match((await E.req('/app/s/kappa/caixa?date=2026-12-05', { cookie: A.cookie })).text, /Dinheiro que deve ter na gaveta<\/b><\/dt><dd><b>R\$\s?90,00/);
  });

  test('2ª revisão do ChatGPT: devolução reenviada, dia anterior aberto, chave reaproveitada, preço e dia da comanda', async () => {
    clock.now = () => T('2026-12-07', '09:00');
    const mk = async (date: string, at: string, name: string, phone: string) => (await createBooking(E.db, shop, { serviceIds: [svc.combo], professionalId: pro, startsAt: T(date, at).toISOString(), name, phone }, { kind: 'staff', ctx })).booking.id;
    // segunda: sinal de 50 em dinheiro; o caixa de segunda fica ABERTO (esqueceram de fechar)
    const m = await mk('2026-12-08', '10:00', 'Cliente M', '11900000012');
    await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { bookingId: m, amount: '50', method: 'dinheiro' } });
    const dm = await E.db.tenant(shop.id, (q: any) => q.one('select id from booking_deposits where booking_id = $1', [m]));
    // terça: devolve 10, e o formulário é enviado duas vezes
    clock.now = () => T('2026-12-08', '09:00');
    await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'abertura', amount: '100' } });
    const key = '6f1c2a40-0000-4000-8000-000000000010';
    for (let i = 0; i < 2; i++) await E.req(`/app/s/kappa/caixa/sinal/${dm.id}/devolver`, { cookie: A.cookie, form: { bookingId: m, amount: '10', reason: 'desconto', requestKey: key, expected: '5000' }, headers: back });
    const rows = await E.db.tenant(shop.id, (q: any) => q.all('select status, amount_cents from booking_deposits where booking_id = $1 order by amount_cents desc', [m]));
    assert.deepEqual(rows.map((r: any) => r.status + ':' + r.amount_cents), ['paid:4000', 'refunded:1000'], 'devolveu uma vez só, e como devolução de outro dia');
    // mesmo formulário reaproveitado para devolver outro valor: avisa
    assert.match(flashOf(await E.req(`/app/s/kappa/caixa/sinal/${dm.id}/devolver`, { cookie: A.cookie, form: { bookingId: m, amount: '20', requestKey: key }, headers: back })), /Atualize a página/);
    // tela antiga (ainda mostrando 50) não devolve de novo
    assert.match(flashOf(await E.req(`/app/s/kappa/caixa/sinal/${dm.id}/devolver`, { cookie: A.cookie, form: { bookingId: m, amount: '10', expected: '5000' }, headers: back })), /sinal mudou/);
    // segunda continua com os 50; terça: 100 de troco − 10 devolvidos
    assert.match((await E.req('/app/s/kappa/caixa?date=2026-12-07', { cookie: A.cookie })).text, /Dinheiro que deve ter na gaveta<\/b><\/dt><dd><b>R\$\s?50,00/);
    assert.match((await E.req('/app/s/kappa/caixa?date=2026-12-08', { cookie: A.cookie })).text, /Dinheiro que deve ter na gaveta<\/b><\/dt><dd><b>R\$\s?90,00/);
    // chave de um lançamento usada para outro: avisa em vez de dizer que deu certo
    const k3 = '6f1c2a40-0000-4000-8000-000000000011';
    await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'reforco', amount: '20', requestKey: k3 } });
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'sangria', amount: '20', requestKey: k3 }, headers: back })), /Atualize a página/);
    // comanda: preço mudou com a tela aberta, ou o dia virou
    clock.now = () => T('2026-12-08', '14:50');
    const n = await mk('2026-12-08', '15:00', 'Cliente N', '11900000013');
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: n, svc: svc.corte, svcPrice: `${svc.corte}:4500`, method1: 'pix' }, headers: back })), /preço de .* mudou/);
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { bookingId: n, method1: 'pix', day: '2026-12-07' }, headers: back })), /O dia virou/);
    const form = (await E.req(`/app/s/kappa/caixa/comanda?booking=${n}`, { cookie: A.cookie })).text;
    assert.match(form, /name="day" value="2026-12-08"/); assert.match(form, new RegExp(`name="svcPrice" value="${svc.corte}:5000"`));
    // horário cancelado com sinal: não mostra "falta receber"
    await E.req(`/app/s/kappa/reserva/${m}/status`, { cookie: A.cookie, form: { to: 'cancelled', note: 'imprevisto' } });
    const pg = (await E.req(`/app/s/kappa/reserva/${m}`, { cookie: A.cookie })).text;
    assert.doesNotMatch(pg, /Falta receber/); assert.match(pg, /O horário não aconteceu/);
    // comanda avulsa: o mesmo envio duas vezes vale uma; o formulário reaproveitado com outro valor avisa
    const k4 = '6f1c2a40-0000-4000-8000-000000000012';
    const walk = { professionalId: pro, productName: ['Pomada', ''], productPrice: ['30', ''], method1: 'pix', requestKey: k4 };
    for (let i = 0; i < 2; i++) assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: walk })), /sale/);
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: { ...walk, productPrice: ['45', ''] }, headers: back })), /Atualize a página/);
    assert.equal((await E.db.tenant(shop.id, (q: any) => q.one('select count(*)::int c from sales where request_key = $1', [k4]))).c, 1);
    // 4ª revisão: despesa reaproveitada com outro motivo; sinal reaproveitado depois de devolver parte; comanda reenviada depois do estorno
    const k5 = '6f1c2a40-0000-4000-8000-000000000013';
    await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'despesa', amount: '20', note: 'Água', requestKey: k5 } });
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/movimento', { cookie: A.cookie, form: { kind: 'despesa', amount: '20', note: 'Lâminas', requestKey: k5 }, headers: back })), /Atualize a página/);
    const o = await mk('2026-12-08', '16:00', 'Cliente O', '11900000014');
    const k6 = '6f1c2a40-0000-4000-8000-000000000014', depForm = { bookingId: o, amount: '50', method: 'pix', requestKey: k6 };
    await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: depForm });
    const dO = await E.db.tenant(shop.id, (q: any) => q.one('select id from booking_deposits where booking_id = $1', [o]));
    await E.req(`/app/s/kappa/caixa/sinal/${dO.id}/devolver`, { cookie: A.cookie, form: { bookingId: o, amount: '20', reason: 'desconto' } });
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/sinal', { cookie: A.cookie, form: { ...depForm, amount: '30' }, headers: back })), /Atualize a página/);
    clock.now = () => T('2026-12-08', '15:50');
    const k7 = '6f1c2a40-0000-4000-8000-000000000015', saleForm = { bookingId: o, method1: 'dinheiro', expectedDeposit: '3000', requestKey: k7 };
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: saleForm })), /sale/);
    const sO = await E.db.tenant(shop.id, (q: any) => q.one(`select id from sales where booking_id = $1 and status = 'paid'`, [o]));
    await E.req(`/app/s/kappa/caixa/venda/${sO.id}/estornar`, { cookie: A.cookie, form: { reason: 'lançado errado' } });
    assert.match(flashOf(await E.req('/app/s/kappa/caixa/comanda', { cookie: A.cookie, form: saleForm, headers: back })), /Atualize a página/);
    assert.equal((await E.db.tenant(shop.id, (q: any) => q.one(`select count(*)::int c from sales where booking_id = $1 and status = 'paid'`, [o]))).c, 0);
  });
});

describe('mapa do site para o Google', () => {
  let E: any;
  before(async () => { E = await env(); await E.signupShop('lambda'); });
  after(() => E.db.close());
  test('sitemap lista páginas comerciais e só barbearias publicadas', async () => {
    await E.db.system((q: any) => q.exec(`update shops set published = true where slug = 'lambda'`));
    const r = await E.req('/sitemap.xml');
    assert.equal(r.status, 200); assert.match(r.res.headers.get('content-type'), /xml/);
    assert.match(r.text, /<loc>http:\/\/localhost\/planos<\/loc>/);
    assert.match(r.text, /<loc>http:\/\/localhost\/b\/lambda<\/loc>/);
    await E.db.system((q: any) => q.exec(`update shops set published = false where slug = 'lambda'`));
    assert.doesNotMatch((await E.req('/sitemap.xml')).text, /\/b\/lambda/);
    assert.match((await E.req('/robots.txt')).text, /Sitemap: http:\/\/localhost\/sitemap\.xml/);
  });
});

describe('página pública sem nenhuma vaga', () => {
  let E: any, shop: any, ids: any;
  before(async () => { E = await env(); await E.signupShop('omega'); shop = (await publicShop(E.db, 'omega'))!; ids = await firstIds(E.db, shop.id); });
  after(() => E.db.close());
  test('sem vaga em nenhum dia: diz isso e oferece pedir encaixe no WhatsApp', async () => {
    await E.db.system(async (q: any) => { await q.exec(`update shops set published = true, phone = '11988887777' where id = $1`, [shop.id]); await q.exec('delete from working_hours where shop_id = $1', [shop.id]); });
    const r = await E.req(`/b/omega?s=${ids.services[0].id}&p=any`);
    assert.equal(r.status, 200);
    assert.match(r.text, /Nenhum horário livre nos próximos dias/);
    assert.match(r.text, /wa\.me\/5511988887777\?text=/);
  });
});


describe('plano Intermediário: dono vê a comissão da equipe', () => {
  let E: any, A: any;
  before(async () => { E = await env(); A = await E.signupShop('sigmaint'); const s = (await publicShop(E.db, 'sigmaint'))!;
    await E.db.system((q: any) => q.exec(`update plans set features = '["agenda","pagina_publica","servicos","equipe","lembretes","clientes","caixa","comissoes"]'::jsonb where id = (select plan_id from saas_subscriptions where shop_id = $1)`, [s.id])); });
  after(() => E.db.close());
  test('Financeiro leva às comissões, que abrem sem pedir o plano Completo', async () => {
    const fin = await E.req('/app/s/sigmaint/financeiro?mes=2026-12', { cookie: A.cookie });
    assert.equal(fin.status, 302); assert.equal(fin.location, '/app/s/sigmaint/comissoes?mes=2026-12');
    const com = await E.req('/app/s/sigmaint/comissoes?mes=2026-12', { cookie: A.cookie });
    assert.equal(com.status, 200); assert.match(com.text, /Comissões por profissional/); assert.match(com.text, /plano Completo/);
  });
});
