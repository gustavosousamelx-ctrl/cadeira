import type { Db, Q } from '../db/db.ts';
import type { Ctx } from './accounts.ts';
import { can, must } from './accounts.ts';
import { AppError, addDays, clock, digits, forbidden, invalid, isDate, localToUtc, notFound, toLocal } from '../lib/core.ts';
import { parseMoney } from './catalog.ts';
import { createHash } from 'node:crypto';

/*
 * Caixa: o que o cliente pagou à barbearia. Separado da assinatura SaaS.
 * Comissão = % do profissional sobre o valor do serviço já descontado (desconto rateado entre os itens).
 * A % fica congelada na venda: mudar a comissão depois não altera vendas passadas. Produtos não geram comissão.
 */
export const METHODS: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', debito: 'Débito', credito: 'Crédito', outro: 'Outro' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const arr = (v: unknown) => (v == null ? [] : Array.isArray(v) ? v : [v]).map(String);
const money = (s: unknown) => { const v = String(s ?? '').trim(); if (!v) return 0; const n = parseMoney(v); if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw invalid('Valor inválido.'); return n; };

export async function planHas(db: Db, shopId: string, feature: string) {
  const r = await db.system((q) => q.one(`select sh.is_demo, p.features from shops sh left join saas_subscriptions s on s.shop_id = sh.id left join plans p on p.id = s.plan_id where sh.id = $1`, [shopId]));
  return !!r && (r.is_demo || (Array.isArray(r.features) && r.features.includes(feature)));
}

/** Dados para a tela da comanda: itens do atendimento, serviços extras e profissionais. */
export async function checkoutData(db: Db, ctx: Ctx, bookingId?: string) {
  must(ctx, 'sales.create');
  return db.tenant(ctx.shop.id, async (q) => {
    let booking: any = null;
    if (bookingId) {
      if (!UUID.test(bookingId)) throw notFound();
      booking = await q.one(`select b.id, b.status, b.starts_at, b.professional_id, b.customer_id, b.price_cents, c.name customer, c.phone, p.name pro_name,
          (select s.paid_at from sales s where s.booking_id = b.id and s.status = 'paid') paid_at
        from bookings b join customers c on c.id = b.customer_id join professionals p on p.id = b.professional_id where b.id = $1`, [bookingId]);
      if (!booking || (!can(ctx, 'agenda.all') && booking.professional_id !== ctx.professionalId)) throw notFound('Atendimento não encontrado.');
      booking.items = await q.all('select service_id, name, price_cents, duration_min from booking_items where booking_id = $1', [bookingId]);
      booking.deposit_cents = await depositOf(q, bookingId);
    }
    const services = await q.all('select id, name, price_cents from services where active order by sort, name');
    const pros = await q.all(`select id, name from professionals where active ${can(ctx, 'agenda.all') ? '' : 'and id = $1'} order by sort, name`, can(ctx, 'agenda.all') ? [] : [ctx.professionalId]);
    const day = toLocal(clock.now(), ctx.shop.timezone).date;
    const closed = !!await q.one('select 1 from cash_closings where day = $1', [day]);
    return { booking, services, pros, closed };
  });
}

async function lockCashDay(q: Q, shop: string, day: string) {
  await q.one('select pg_advisory_xact_lock(hashtext($1), hashtext($2))', [shop, day]);
}

/** Sinal já pago (e não devolvido) de um horário. */
async function depositOf(q: Q, bookingId: string): Promise<number> {
  return (await q.one(`select coalesce(sum(amount_cents),0)::int v from booking_deposits where booking_id = $1 and status = 'paid'`, [bookingId]))!.v;
}

const fmt = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** Chave do formulário (campo oculto requestKey): o mesmo envio repetido não lança duas vezes. */
const formKey = (f: Record<string, any>) => { const k = String(f.requestKey ?? ''); return UUID.test(k) ? k : null; };
/** Impressão de tudo o que veio no formulário (menos a chave): reenvio igual confirma, formulário antigo com outros dados não. */
const formHash = (f: Record<string, any>) => createHash('sha256').update(JSON.stringify(Object.keys(f).filter((k) => k !== 'requestKey').sort().map((k) => [k, arr(f[k]).map((v: any) => String(v).trim())]))).digest('hex').slice(0, 32);
const STALE = 'Esta tela já foi usada para outro lançamento. Atualize a página e lance de novo.';
const dayClosed = async (q: Q, day: string) => !!await q.one('select 1 from cash_closings where day = $1', [day]);

export async function createSale(db: Db, ctx: Ctx, f: Record<string, any>) {
  must(ctx, 'sales.create');
  const bookingId = String(f.bookingId || '');
  const requestKey = !f.requestKey ? null : String(f.requestKey);
  const requestHash = formHash(f);
  if (requestKey && !UUID.test(requestKey)) throw invalid('Reabra a comanda para continuar.');
  const extraServices = [...new Set(arr(f.svc))];
  if (extraServices.some(id => !UUID.test(id))) throw invalid('Confira os serviços selecionados.');
  const names = arr(f.productName), prices = arr(f.productPrice);
  const products: { name: string; price: number }[] = [];
  for (let i = 0; i < Math.max(names.length, prices.length); i++) {
    const name = (names[i] || '').trim(), raw = (prices[i] || '').trim();
    if (!name && !raw) continue;
    const price = money(raw);
    if (!name || name.length > 80 || price === 0) throw invalid('Informe o nome e o preço de cada produto adicionado.');
    products.push({ name, price });
  }
  const discount = money(f.discount);
  const pays = [[f.method1, f.amount1], [f.method2, f.amount2]].map(([m, a]) => ({ method: String(m || ''), raw: String(a ?? '').trim() }));
  const now = clock.now();
  return db.tenant(ctx.shop.id, async (q) => {
    const day = toLocal(now, ctx.shop.timezone).date;
    await lockCashDay(q, ctx.shop.id, day);
    const previousSale = () => q.one('select id, status, request_hash from sales where created_by = $1 and request_key = $2', [ctx.user.id, requestKey]);
    // mesmo formulário enviado de novo: confirma a venda que já entrou, se for a mesma (conferido abaixo, com o total)
    const previous = requestKey ? await previousSale() : null;
    if (!previous) {
      if (f.day && String(f.day) !== day) throw invalid('O dia virou enquanto a comanda estava aberta. Confira e receba de novo.');
      if (await q.one('select 1 from cash_closings where day = $1', [day])) throw invalid('O caixa deste dia já foi fechado.');
    }
    let booking: any = null, proId: string | null = null, customerId: string | null = null;
    const items: { kind: 'service' | 'product'; service_id: string | null; name: string; unit: number; pro: string | null }[] = [];
    if (bookingId) {
      if (!UUID.test(bookingId)) throw notFound();
      booking = await q.one('select id, status, starts_at, professional_id, customer_id from bookings where id = $1 for update', [bookingId]);
      if (!booking || (!can(ctx, 'agenda.all') && booking.professional_id !== ctx.professionalId)) throw notFound('Atendimento não encontrado.');
      if (!['confirmed', 'completed'].includes(booking.status)) throw invalid('Só dá para fechar comanda de horário confirmado ou atendido.');
      if (await q.one(`select 1 from sales where booking_id = $1 and status = 'paid'`, [bookingId])) throw invalid('A comanda deste atendimento já foi fechada.');
      if (new Date(booking.starts_at).getTime() > now.getTime() + 30 * 60_000) throw invalid('A comanda abre a partir de 30 minutos antes do horário.');
      proId = booking.professional_id; customerId = booking.customer_id;
      for (const it of await q.all('select service_id, name, price_cents from booking_items where booking_id = $1', [bookingId])) items.push({ kind: 'service', service_id: it.service_id, name: it.name, unit: it.price_cents, pro: proId });
    } else {
      proId = String(f.professionalId || '');
      if (!UUID.test(proId) || !(await q.one('select 1 from professionals where id = $1 and active', [proId]))) throw invalid('Escolha o profissional.');
      if (!can(ctx, 'agenda.all') && proId !== ctx.professionalId) throw forbidden('Você só pode lançar vendas suas.');
      const phone = digits(f.customerPhone), name = String(f.customerName || '').trim();
      if (phone) {
        if (!/^\d{10,11}$/.test(phone)) throw invalid('WhatsApp do cliente inválido.');
        customerId = (await q.one('insert into customers (shop_id, name, phone) values ($1,$2,$3) on conflict (shop_id, phone) do update set phone = excluded.phone returning id', [ctx.shop.id, name.length >= 2 ? name : 'Cliente', phone]))!.id;
      }
    }
    if (extraServices.length) {
      const services = await q.all('select id, name, price_cents from services where id = any($1::uuid[]) and active order by sort, name, id', [extraServices]);
      if (services.length !== extraServices.length) throw invalid('Um serviço selecionado não está mais disponível. Revise a comanda.');
      // preço que estava na tela (svcPrice = "id:centavos"): se mudou nesse meio tempo, pede para conferir
      const shown = new Map(arr(f.svcPrice).map((x: any) => String(x).split(':') as [string, string]));
      for (const s of services) if (shown.has(s.id) && Number(shown.get(s.id)) !== s.price_cents) throw invalid(`O preço de ${s.name} mudou para ${fmt(s.price_cents)} enquanto a comanda estava aberta. Confira e receba de novo.`);
      for (const s of services) items.push({ kind: 'service', service_id: s.id, name: s.name, unit: s.price_cents, pro: proId });
    }
    for (const p of products) items.push({ kind: 'product', service_id: null, name: p.name, unit: p.price, pro: proId });
    if (!items.length) throw invalid('Adicione pelo menos um item à comanda.');
    const subtotal = items.reduce((s, i) => s + i.unit, 0);
    if (discount > subtotal) throw invalid('O desconto não pode ser maior que o total.');
    const total = subtotal - discount;
    // sinal pago antes: já entrou no caixa do dia em que foi recebido; aqui só falta o restante
    const deposit = booking ? await depositOf(q, booking.id) : 0;
    if (f.expectedDeposit !== undefined && String(f.expectedDeposit) !== '' && Number(f.expectedDeposit) !== deposit) throw invalid(`O sinal deste horário mudou enquanto a comanda estava aberta (agora: ${fmt(deposit)}). Confira o valor e receba de novo.`);
    if (deposit > total) throw invalid(`O sinal já pago (${fmt(deposit)}) é maior que o total da comanda (${fmt(total)}). Na página do horário, devolva ${fmt(deposit - total)} do sinal e feche a comanda de novo.`);
    const due = total - deposit;
    // pagamento: o 1º método leva o restante quando o valor fica em branco (pagamento dividido)
    if (Boolean(pays[1].method) !== Boolean(pays[1].raw)) throw invalid('Informe a segunda forma de pagamento e o valor da parte.');
    const p2 = money(pays[1].raw);
    if (pays[1].method && (p2 <= 0 || p2 >= due || pays[1].method === pays[0].method)) throw invalid('Escolha duas formas diferentes e divida o valor entre elas.');
    const p1 = pays[0].raw ? money(pays[0].raw) : due - p2;
    const payments = [{ method: pays[0].method, amount: p1 }, { method: pays[1].method, amount: p2 }].filter((p) => p.amount > 0);
    for (const p of payments) if (!METHODS[p.method]) throw invalid('Escolha a forma de pagamento.');
    if (due > 0 && !payments.length) throw invalid('Informe como o cliente pagou.');
    const paid = payments.reduce((s, p) => s + p.amount, 0);
    if (paid !== due) throw invalid(deposit
      ? `A soma dos pagamentos (${fmt(paid)}) precisa ser igual ao que falta receber (${fmt(due)}: total ${fmt(total)} menos sinal ${fmt(deposit)}).`
      : `A soma dos pagamentos (${fmt(paid)}) precisa ser igual ao total (${fmt(total)}).`);
    const cash = payments.find(p => p.method === 'dinheiro');
    if (cash && String(f.cashReceived ?? '').trim() && money(f.cashReceived) < cash.amount) throw invalid('O dinheiro recebido é menor que a parte em dinheiro da comanda.');
    const pct = new Map((await q.all('select id, commission_pct::float pct from professionals where id = any($1::uuid[])', [[...new Set(items.map((i) => i.pro).filter(Boolean))]])).map((r) => [r.id, r.pct as number]));
    if (previous) {
      if (previous.status !== 'paid' || previous.request_hash !== requestHash) throw invalid(STALE);
      return previous.id as string;
    }
    const sale = await q.one(`insert into sales (shop_id, booking_id, customer_id, status, subtotal_cents, discount_cents, total_cents, paid_at, created_by, request_key, deposit_cents, request_hash)
      values ($1,$2,$3,'paid',$4,$5,$6,$7,$8,$9,$10,$11) on conflict (shop_id,created_by,request_key) do nothing returning id`,
      [ctx.shop.id, booking?.id ?? null, customerId, subtotal, discount, total, now, ctx.user.id, requestKey, deposit, requestHash]);
    if (!sale) return (await previousSale())!.id as string;
    // Arredonda o desconto acumulado para distribuir os centavos sem criar um item acima do preço original.
    let grossSoFar = 0, discountSoFar = 0;
    for (const it of items) {
      grossSoFar += it.unit;
      const cumulativeDiscount = Math.round(discount * grossSoFar / (subtotal || 1));
      const net = it.unit - (cumulativeDiscount - discountSoFar);
      discountSoFar = cumulativeDiscount;
      const p = it.kind === 'service' && it.pro ? pct.get(it.pro) ?? 0 : 0;
      await q.exec(`insert into sale_items (shop_id, sale_id, kind, service_id, name, unit_cents, total_cents, professional_id, commission_pct, commission_cents) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [ctx.shop.id, sale.id, it.kind, it.service_id, it.name, it.unit, net, it.pro, p, Math.round((net * p) / 100)]);
    }
    for (const p of payments) await q.exec('insert into sale_payments (shop_id, sale_id, method, amount_cents) values ($1,$2,$3,$4)', [ctx.shop.id, sale.id, p.method, p.amount]);
    if (booking?.status === 'confirmed') {
      await q.exec(`update bookings set status = 'completed', updated_at = now() where id = $1`, [booking.id]);
      await q.exec(`insert into booking_events (shop_id, booking_id, from_status, to_status, actor, actor_user_id, note) values ($1,$2,'confirmed','completed','staff',$3,'comanda fechada')`, [ctx.shop.id, booking.id, ctx.user.id]);
    }
    await q.exec(`insert into audit_log (shop_id, user_id, action, entity, entity_id, meta) values ($1,$2,'sale.created','sale',$3,$4)`, [ctx.shop.id, ctx.user.id, sale.id, JSON.stringify({ total_cents: total, discount_cents: discount, deposit_cents: deposit })]);
    return sale.id as string;
  });
}

const dayRange = (ctx: Ctx, day: string) => [localToUtc(day, 0, ctx.shop.timezone), localToUtc(addDays(day, 1), 0, ctx.shop.timezone)];

export async function voidSale(db: Db, ctx: Ctx, id: string, reason: string) {
  must(ctx, 'sales.void');
  if (!UUID.test(id)) throw notFound();
  await db.tenant(ctx.shop.id, async (q) => {
    const s = await q.one('select id, status, paid_at from sales where id = $1 for update', [id]);
    if (!s) throw notFound('Venda não encontrada.');
    if (s.status !== 'paid') throw invalid('Esta venda já foi estornada.');
    const day = toLocal(new Date(s.paid_at), ctx.shop.timezone).date;
    await lockCashDay(q, ctx.shop.id, day);
    if (await q.one('select 1 from cash_closings where day = $1', [day])) throw invalid('O caixa deste dia já foi fechado. Estornos depois do fechamento não são permitidos.');
    await q.exec(`update sales set status = 'void', void_reason = $2 where id = $1`, [id, (reason || 'Estornada').slice(0, 140)]);
    await q.exec(`insert into audit_log (shop_id, user_id, action, entity, entity_id, meta) values ($1,$2,'sale.voided','sale',$3,$4)`, [ctx.shop.id, ctx.user.id, id, JSON.stringify({ reason: (reason || '').slice(0, 140) })]);
  });
}

/* ---------- sinal (pago antes do atendimento) ---------- */

/** Registra um sinal no horário. Entra no caixa de hoje e é abatido na comanda. */
export async function addDeposit(db: Db, ctx: Ctx, bookingId: string, f: Record<string, any>) {
  must(ctx, 'sales.create');
  if (!UUID.test(bookingId)) throw notFound();
  const method = String(f.method || '');
  if (!METHODS[method]) throw invalid('Escolha como o sinal foi pago.');
  const amount = money(f.amount);
  if (amount <= 0) throw invalid('Informe o valor do sinal.');
  const now = clock.now();
  const key = formKey(f);
  return db.tenant(ctx.shop.id, async (q) => {
    const day = toLocal(now, ctx.shop.timezone).date;
    await lockCashDay(q, ctx.shop.id, day);
    if (f.day && String(f.day) !== day) throw invalid('O dia virou enquanto a tela estava aberta. Registre o sinal de novo.');
    const again = key ? await q.one('select id, request_hash from booking_deposits where created_by = $1 and request_key = $2', [ctx.user.id, key]) : null;
    if (again) { if (again.request_hash !== formHash(f)) throw invalid(STALE); return again.id as string; }
    if (await dayClosed(q, day)) throw invalid('O caixa de hoje já foi fechado. Registre o sinal amanhã.');
    const b = await q.one('select id, status, professional_id, price_cents from bookings where id = $1 for update', [bookingId]);
    if (!b || (!can(ctx, 'agenda.all') && b.professional_id !== ctx.professionalId)) throw notFound('Atendimento não encontrado.');
    if (!['pending', 'confirmed'].includes(b.status)) throw invalid('Só dá para registrar sinal em horário marcado que ainda não foi atendido.');
    const already = await depositOf(q, bookingId);
    if (already + amount > b.price_cents) throw invalid(`O sinal não pode passar do valor do horário (${fmt(b.price_cents)}). Já pago: ${fmt(already)}.`);
    const d = await q.one(`insert into booking_deposits (shop_id, booking_id, method, amount_cents, paid_at, created_by, request_key, request_hash) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [ctx.shop.id, bookingId, method, amount, now, ctx.user.id, key, formHash(f)]);
    await q.exec(`insert into booking_events (shop_id, booking_id, from_status, to_status, actor, actor_user_id, note) values ($1,$2,$3,$3,'staff',$4,$5)`, [ctx.shop.id, bookingId, b.status, ctx.user.id, `Sinal de ${fmt(amount)} (${METHODS[method]})`]);
    await q.exec(`insert into audit_log (shop_id, user_id, action, entity, entity_id, meta) values ($1,$2,'deposit.created','booking',$3,$4)`, [ctx.shop.id, ctx.user.id, bookingId, JSON.stringify({ deposit_id: d!.id, amount_cents: amount, method })]);
    return d!.id as string;
  });
}

/**
 * Devolve um sinal (antes da comanda do horário).
 * Caixa do dia do sinal ainda aberto: o sinal é anulado e some daquele dia.
 * Caixa daquele dia já fechado: o sinal continua lá e a devolução sai no caixa de hoje, pela mesma forma
 * de pagamento (Pix devolvido não mexe na gaveta; dinheiro devolvido sai da gaveta).
 */
export async function voidDeposit(db: Db, ctx: Ctx, id: string, f: Record<string, any> = {}) {
  const reason = String(f.reason ?? ''), partial = f.amount, key = formKey(f);
  must(ctx, 'sales.void');
  if (!UUID.test(id)) throw notFound();
  await db.tenant(ctx.shop.id, async (q) => {
    const d = await q.one('select id, booking_id, status, paid_at, amount_cents, method from booking_deposits where id = $1 for update', [id]);
    if (!d) throw notFound('Sinal não encontrado.');
    // reenvio do mesmo formulário de devolução: já foi feito
    const prev = key ? await q.one('select request_hash from booking_deposits where created_by = $1 and request_key = $2', [ctx.user.id, key]) : null;
    if (prev) {
      if (prev.request_hash !== formHash({ ...f, depositId: id })) throw invalid(STALE);
      return;
    }
    if (d.status !== 'paid') throw invalid('Este sinal já foi devolvido.');
    const now = clock.now();
    const day = toLocal(new Date(d.paid_at), ctx.shop.timezone).date, today = toLocal(now, ctx.shop.timezone).date;
    for (const x of [...new Set([day, today])].sort()) await lockCashDay(q, ctx.shop.id, x);
    if (f.expected !== undefined && String(f.expected) !== '' && Number(f.expected) !== d.amount_cents) throw invalid(`Este sinal mudou enquanto a tela estava aberta (agora: ${fmt(d.amount_cents)}). Confira antes de devolver.`);
    // no mesmo dia em que entrou, a devolução anula o sinal; em outro dia, ele continua naquele dia e a devolução sai hoje
    // (mesmo que o caixa daquele dia ainda esteja aberto: o dia que já passou não muda)
    const late = day !== today;
    // trava o horário como a comanda faz: devolver o sinal e fechar a comanda ao mesmo tempo não podem passar os dois
    const b = await q.one('select status from bookings where id = $1 for update', [d.booking_id]);
    if (await q.one(`select 1 from sales where booking_id = $1 and status = 'paid'`, [d.booking_id])) throw invalid('A comanda deste horário já foi fechada com o sinal. Estorne a comanda antes.');
    if (await dayClosed(q, today)) throw invalid('O caixa de hoje já foi fechado. Devolva o sinal amanhã.');
    const part = partial === undefined || String(partial).trim() === '' ? d.amount_cents : money(partial);
    if (part <= 0 || part > d.amount_cents) throw invalid(`Informe quanto devolver (até ${fmt(d.amount_cents)}).`);
    const why = (reason || 'Devolvido').slice(0, 140);
    if (part === d.amount_cents) {
      await q.exec(`update booking_deposits set status = $3, void_reason = $2, refunded_at = $4 where id = $1`, [id, why, late ? 'refunded' : 'void', late ? now : null]);
    } else {
      // devolução de parte: o sinal se divide em duas linhas com o mesmo dia e forma; a parte devolvida
      // segue a mesma regra da devolução inteira, então o total do dia em que o sinal entrou não muda
      await q.exec('update booking_deposits set amount_cents = amount_cents - $2 where id = $1', [id, part]);
      await q.exec(`insert into booking_deposits (shop_id, booking_id, method, amount_cents, paid_at, status, void_reason, refunded_at, created_by, request_key, request_hash) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [ctx.shop.id, d.booking_id, d.method, part, d.paid_at, late ? 'refunded' : 'void', why, late ? now : null, ctx.user.id, key, formHash({ ...f, depositId: id })]);
    }
    await q.exec(`insert into booking_events (shop_id, booking_id, from_status, to_status, actor, actor_user_id, note) values ($1,$2,$3,$3,'staff',$4,$5)`, [ctx.shop.id, d.booking_id, b!.status, ctx.user.id, `${part === d.amount_cents ? 'Sinal' : 'Parte do sinal:'} ${fmt(part)} devolvido`]);
    await q.exec(`insert into audit_log (shop_id, user_id, action, entity, entity_id, meta) values ($1,$2,'deposit.voided','booking',$3,$4)`, [ctx.shop.id, ctx.user.id, d.booking_id, JSON.stringify({ deposit_id: id, amount_cents: part, late, reason: (reason || '').slice(0, 140) })]);
  });
}

/** Sinais de um horário (para a tela do agendamento). */
export async function depositsOf(db: Db, ctx: Ctx, bookingId: string) {
  if (!UUID.test(bookingId)) return [];
  return db.tenant(ctx.shop.id, (q) => q.all('select id, method, amount_cents, paid_at, status, void_reason from booking_deposits where booking_id = $1 order by paid_at', [bookingId]));
}

/* ---------- gaveta: troco inicial, reforço, despesa e sangria ---------- */
export const MOVES: Record<string, { label: string; sign: 1 | -1 }> = {
  abertura: { label: 'Troco inicial', sign: 1 },
  reforco: { label: 'Colocar mais troco', sign: 1 },
  despesa: { label: 'Gasto pago com dinheiro da gaveta', sign: -1 },
  sangria: { label: 'Retirada da gaveta (guardar ou levar)', sign: -1 },
};

export async function addCashMove(db: Db, ctx: Ctx, f: Record<string, any>) {
  must(ctx, 'cash.manage');
  const kind = String(f.kind || '');
  if (!MOVES[kind]) throw invalid('Escolha o tipo de movimento.');
  const amount = money(f.amount);
  if (amount <= 0) throw invalid('Informe o valor.');
  const note = String(f.note ?? '').trim().slice(0, 120);
  if (kind === 'despesa' && note.length < 2) throw invalid('Diga com o que foi o gasto (ex.: material de limpeza).');
  const key = formKey(f);
  return db.tenant(ctx.shop.id, async (q) => {
    const day = toLocal(clock.now(), ctx.shop.timezone).date;
    await lockCashDay(q, ctx.shop.id, day);
    if (f.day && String(f.day) !== day) throw invalid('O dia virou enquanto a tela estava aberta. Confira se o lançamento é de hoje e lance de novo.');
    const again = key ? await q.one('select id, request_hash from cash_moves where created_by = $1 and request_key = $2', [ctx.user.id, key]) : null;
    if (again) { if (again.request_hash !== formHash(f)) throw invalid(STALE); return again.id as string; }
    if (await dayClosed(q, day)) throw invalid('O caixa de hoje já foi fechado.');
    if (kind === 'abertura' && await q.one(`select 1 from cash_moves where day = $1 and kind = 'abertura' and status = 'ok'`, [day])) throw invalid('O troco inicial de hoje já foi lançado. Para colocar mais dinheiro, use "Colocar mais troco".');
    const m = await q.one('insert into cash_moves (shop_id, day, kind, amount_cents, note, created_by, request_key, request_hash) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', [ctx.shop.id, day, kind, amount, note, ctx.user.id, key, formHash(f)]);
    await q.exec(`insert into audit_log (shop_id, user_id, action, entity, entity_id, meta) values ($1,$2,'cash.move','cash',$3,$4)`, [ctx.shop.id, ctx.user.id, m!.id, JSON.stringify({ day, kind, amount_cents: amount })]);
    return m!.id as string;
  });
}

export async function voidCashMove(db: Db, ctx: Ctx, id: string) {
  must(ctx, 'cash.manage');
  if (!UUID.test(id)) throw notFound();
  await db.tenant(ctx.shop.id, async (q) => {
    const m = await q.one('select id, day::text as d, status from cash_moves where id = $1 for update', [id]);
    if (!m) throw notFound('Movimento não encontrado.');
    const day = String(m.d);
    await lockCashDay(q, ctx.shop.id, day);
    if (await dayClosed(q, day)) throw invalid('O caixa deste dia já foi fechado.');
    if (m.status !== 'ok') throw invalid('Este movimento já foi desfeito.');
    await q.exec(`update cash_moves set status = 'void' where id = $1`, [id]);
    await q.exec(`insert into audit_log (shop_id, user_id, action, entity, entity_id, meta) values ($1,$2,'cash.move_voided','cash',$3,$4)`, [ctx.shop.id, ctx.user.id, id, JSON.stringify({ day })]);
  });
}

/**
 * Conta da gaveta de um dia, a mesma usada na tela e no fechamento:
 * dinheiro esperado = troco inicial + reforços + vendas em dinheiro + sinais em dinheiro − despesas − sangrias.
 * Recebido no dia = pagamentos das comandas + sinais recebidos no dia (por forma de pagamento).
 */
async function drawer(q: Q, day: string, a: Date, b: Date) {
  const pay = await q.all(`select p.method, sum(p.amount_cents)::int v from sales s join sale_payments p on p.sale_id = s.id
    where s.status = 'paid' and s.paid_at >= $1 and s.paid_at < $2 group by 1`, [a, b]);
  const dep = await q.all(`select method, sum(amount_cents)::int v from booking_deposits where status in ('paid','refunded') and paid_at >= $1 and paid_at < $2 group by 1`, [a, b]);
  // sinais de outros dias devolvidos hoje saem pela mesma forma em que entraram
  const ref = await q.all(`select method, sum(amount_cents)::int v from booking_deposits where status = 'refunded' and refunded_at >= $1 and refunded_at < $2 group by 1`, [a, b]);
  const mv = await q.all(`select kind, sum(amount_cents)::int v from cash_moves where day = $1 and status = 'ok' group by 1`, [day]);
  const byMethod: Record<string, number> = {};
  for (const r of [...pay, ...dep]) byMethod[r.method] = (byMethod[r.method] ?? 0) + r.v;
  for (const r of ref) byMethod[r.method] = (byMethod[r.method] ?? 0) - r.v;
  const deposits = dep.reduce((s, r) => s + r.v, 0), refunds = ref.reduce((s, r) => s + r.v, 0);
  const m = (k: string) => mv.find((r) => r.kind === k)?.v ?? 0;
  const opening = m('abertura'), reinforce = m('reforco'), expenses = m('despesa'), withdrawals = m('sangria');
  const cashIn = byMethod.dinheiro ?? 0;
  return {
    byMethod, deposits, refunds, total: Object.values(byMethod).reduce((x, y) => x + y, 0),
    opening, reinforce, expenses, withdrawals, cashIn,
    expectedCash: opening + reinforce + cashIn - expenses - withdrawals,
  };
}

/** Caixa do dia: vendas, sinais, movimentos da gaveta, totais por forma de pagamento, atendimentos sem comanda e fechamento. */
export async function cashDay(db: Db, ctx: Ctx, day: string) {
  must(ctx, 'cash.view');
  if (!isDate(day)) throw invalid('Data inválida.');
  const [a, b] = dayRange(ctx, day);
  return db.tenant(ctx.shop.id, async (q) => {
    const sales = await q.all(`select s.id, s.status, s.total_cents, s.discount_cents, s.deposit_cents, s.paid_at, s.void_reason, s.booking_id, c.name customer,
        (select string_agg(i.name, ' + ' order by i.id) from sale_items i where i.sale_id = s.id) items,
        (select string_agg(distinct p.name, ', ') from sale_items i join professionals p on p.id = i.professional_id where i.sale_id = s.id) pros,
        (select json_agg(json_build_object('method', m.method, 'amount', m.amount_cents)) from sale_payments m where m.sale_id = s.id) pays
      from sales s left join customers c on c.id = s.customer_id where s.paid_at >= $1 and s.paid_at < $2 order by s.paid_at desc`, [a, b]);
    const deposits = await q.all(`select d.id, d.booking_id, d.method, d.amount_cents, d.paid_at, d.status, d.void_reason, d.refunded_at, c.name customer, b.starts_at,
        (d.refunded_at >= $1 and d.refunded_at < $2 and not (d.paid_at >= $1 and d.paid_at < $2)) refund_only
      from booking_deposits d join bookings b on b.id = d.booking_id join customers c on c.id = b.customer_id
      where (d.paid_at >= $1 and d.paid_at < $2) or (d.refunded_at >= $1 and d.refunded_at < $2) order by d.paid_at desc`, [a, b]);
    const moves = await q.all(`select id, kind, amount_cents, note, status, created_at from cash_moves where day = $1 order by created_at`, [day]);
    const dr = await drawer(q, day, a, b);
    const { byMethod, total } = dr;
    const realized = sales.filter((x) => x.status === 'paid').reduce((s, x) => s + x.total_cents, 0);
    const pending = await q.all(`select b.id, b.starts_at, b.status, b.price_cents, c.name customer, p.name pro_name from bookings b join customers c on c.id = b.customer_id join professionals p on p.id = b.professional_id
      where b.starts_at >= $1 and b.starts_at < $2 and b.status in ('completed','confirmed') and b.starts_at <= $3
        and not exists (select 1 from sales s where s.booking_id = b.id and s.status = 'paid') order by b.starts_at`, [a, b, new Date(clock.now().getTime() + 30 * 60_000)]);
    const closing = await q.one('select * from cash_closings where day = $1', [day]);
    const today = toLocal(clock.now(), ctx.shop.timezone).date;
    const todayClosed = day === today ? !!closing : !!await q.one('select 1 from cash_closings where day = $1', [today]);
    return { sales, deposits, moves, drawer: dr, realized, byMethod, total, count: sales.filter((x) => x.status === 'paid').length, pending, closing, todayClosed };
  });
}

export async function closeCash(db: Db, ctx: Ctx, day: string, counted: string, note: string, shownExpected?: string) {
  must(ctx, 'cash.manage');
  if (!isDate(day)) throw invalid('Data inválida.');
  if (day > toLocal(clock.now(), ctx.shop.timezone).date) throw invalid('Não dá para fechar o caixa de um dia que ainda não chegou.');
  const cnt = money(counted);
  const [start, end] = dayRange(ctx, day);
  try {
    await db.tenant(ctx.shop.id, async (q) => {
      await lockCashDay(q, ctx.shop.id, day);
      const d = await drawer(q, day, start, end);
      // a gaveta mudou depois que a tela foi aberta (sangria, venda, sinal): contar de novo
      if (shownExpected !== undefined && shownExpected !== '' && Number(shownExpected) !== d.expectedCash) throw invalid(`Entrou ou saiu dinheiro da gaveta enquanto você contava. Agora devem ter ${fmt(d.expectedCash)}. Confira e conte de novo.`);
      await q.exec(`insert into cash_closings (shop_id, day, total_cents, expected_cash_cents, counted_cash_cents, note, closed_by, opening_cents, moves_in_cents, moves_out_cents)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [ctx.shop.id, day, d.total, d.expectedCash, cnt, String(note || '').slice(0, 200), ctx.user.id, d.opening, d.reinforce, d.expenses + d.withdrawals]);
      await q.exec(`insert into audit_log (shop_id, user_id, action, entity, meta) values ($1,$2,'cash.closed','cash',$3)`, [ctx.shop.id, ctx.user.id, JSON.stringify({ day, expected: d.expectedCash, counted: cnt })]);
    });
  } catch (e: any) { if (e.code === '23505') throw invalid('O caixa deste dia já foi fechado.'); throw e; }
}

/** Financeiro do mês (dados reais das comandas pagas). Profissional sem permissão de relatório vê só o que é dele. */
export async function monthReport(db: Db, ctx: Ctx, month: string, onlyPro?: string | null) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw invalid('Mês inválido.');
  if (!onlyPro) must(ctx, 'reports.view');
  const first = month + '-01';
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const a = localToUtc(first, 0, ctx.shop.timezone), b = localToUtc(next, 0, ctx.shop.timezone);
  return db.tenant(ctx.shop.id, async (q) => {
    const P = onlyPro ? [a, b, onlyPro] : [a, b];
    const proFilter = onlyPro ? 'and i.professional_id = $3' : '';
    const items = await q.all(`select i.kind, i.name, i.total_cents, i.commission_cents, i.professional_id, s.paid_at, s.id sale_id from sale_items i join sales s on s.id = i.sale_id
      where s.status = 'paid' and s.paid_at >= $1 and s.paid_at < $2 ${proFilter}`, P);
    const pros = await q.all('select id, name, commission_pct::float pct from professionals order by sort, name');
    // formas de pagamento do mês: comandas + sinais recebidos no mês
    const pays = onlyPro ? [] : await q.all(`select method, sum(v)::int v from (
        select m.method, m.amount_cents v from sale_payments m join sales s on s.id = m.sale_id where s.status = 'paid' and s.paid_at >= $1 and s.paid_at < $2
        union all select method, amount_cents from booking_deposits where status in ('paid','refunded') and paid_at >= $1 and paid_at < $2
        union all select method, -amount_cents from booking_deposits where status = 'refunded' and refunded_at >= $1 and refunded_at < $2) x group by 1 order by 2 desc`, [a, b]);
    // sinais que ficaram com a casa: horário cancelado ou falta, sem devolução (entram no recebido, não no faturamento de serviços)
    const kept = onlyPro ? 0 : (await q.one(`select coalesce(sum(d.amount_cents),0)::int v from booking_deposits d join bookings bo on bo.id = d.booking_id where d.status = 'paid' and d.paid_at >= $1 and d.paid_at < $2 and bo.status in ('cancelled','no_show')`, [a, b]))!.v;
    const bk = await q.one(`select count(*) filter (where status = 'completed')::int done, count(*) filter (where status = 'no_show')::int noshow from bookings where starts_at >= $1 and starts_at < $2 ${onlyPro ? 'and professional_id = $3' : ''}`, P);
    const revenue = items.reduce((s, i) => s + i.total_cents, 0);
    const salesN = new Set(items.map((i) => i.sale_id)).size;
    const byPro = pros.map((p) => { const mine = items.filter((i) => i.professional_id === p.id); return { id: p.id, name: p.name, pct: p.pct, services: mine.filter((i) => i.kind === 'service').reduce((s, i) => s + i.total_cents, 0), products: mine.filter((i) => i.kind === 'product').reduce((s, i) => s + i.total_cents, 0), commission: mine.reduce((s, i) => s + i.commission_cents, 0), count: new Set(mine.map((i) => i.sale_id)).size }; }).filter((p) => (onlyPro ? p.id === onlyPro : p.count > 0));
    const bySvc = new Map<string, { n: number; v: number }>();
    for (const i of items) { const k = i.name; const x = bySvc.get(k) ?? { n: 0, v: 0 }; x.n++; x.v += i.total_cents; bySvc.set(k, x); }
    const days: { day: string; v: number }[] = [];
    for (let d = first; d < next; d = addDays(d, 1)) days.push({ day: d, v: 0 });
    for (const i of items) { const d = toLocal(new Date(i.paid_at), ctx.shop.timezone).date; const x = days.find((z) => z.day === d); if (x) x.v += i.total_cents; }
    return { month, revenue, salesN, ticket: salesN ? Math.round(revenue / salesN) : 0, pays, byPro, bySvc: [...bySvc.entries()].map(([name, x]) => ({ name, ...x })).sort((p, q2) => q2.v - p.v), days, kept, done: bk!.done, noshow: bk!.noshow, commissionTotal: items.reduce((s, i) => s + i.commission_cents, 0) };
  });
}
export { AppError };
