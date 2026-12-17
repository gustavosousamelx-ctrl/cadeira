import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import type { Db } from './db/db.ts';
import { AppError, PLATFORM, sha256, newToken, clock, rateLimit, slugify, toLocal, notFound, addDays, digits, isDate, localToUtc } from './lib/core.ts';

/** O campo de cliente sugere "Nome — (11) 98765-4321": separa nome e telefone quando o cliente vem da lista. */
function splitPick(name: string, phone: string): [string, string] {
  const i = name.indexOf(' — ');
  if (i < 0) return [name, phone];
  return [name.slice(0, i).trim(), digits(phone) ? phone : digits(name.slice(i + 3))];
}
import { mfaState, mfaStart, mfaEnable, mfaVerifySession, mfaDisable, changePassword, signup, login, logout, userFromSession, contextFor, shopsOf, publicShop, createSession, grantStaffAccess, can, must, requestPasswordReset, resetTokenValid, resetPassword, activePlanById, setNiche, type User, type Ctx } from './domain/accounts.ts';
import { NICHES, isNiche, words } from './domain/niches.ts';
import { deliverSupportNotices, mailerFromEnv, type Mailer } from './lib/mail.ts';
import { ICON_SVG } from './web/html.ts';
import { unseenOnline, markOnlineSeen, recentOnline, availability, availabilityRange, quote, createBooking, changeStatus, agendaDay, findByToken, cancelByCustomer, confirmByCustomer, rescheduleOptions, rescheduleByCustomer, staffMoveOptions, rescheduleByStaff, manageToken, linkSecret, remindersFor, markReminded, reminderText, waNumber, markReviewRequested, reviewText } from './domain/booking.ts';
import { listServices, saveService, saveServicesBulk, setServiceActive, listPros, savePro, setProActive, saveHours, getHours, addTimeOff, removeTimeOff, upcomingTimeOff, savePage, setPublished } from './domain/catalog.ts';
import * as site from './web/site.ts';
import * as panel from './web/panel.ts';
import QRCode from 'qrcode';
import { exportAll, encryptBackup } from './db/dump.ts';
import { otpauthUrl } from './lib/totp.ts';
import * as shopView from './web/shop.ts';
import * as billingView from './web/billing.ts';
import * as adminView from './web/admin.ts';
import type { BillingProvider } from './billing/providers.ts';
import { providerFromEnv } from './billing/providers.ts';
import { entitlement, loadSub, startCheckout, changePlan, cancelSubscription, resumeSubscription, handleWebhook, reconcile, paymentsOf, activePlans, type Entitlement } from './billing/billing.ts';
import * as admin from './domain/admin.ts';
import * as ops from './web/ops.ts';
import { saveImage, removeImage, imageVersions, loadImage, kindFromPath, saveProPhoto, removeProPhoto, proPhotoVersions, loadProPhoto, isUuid } from './domain/images.ts';
import { checkoutData, createSale, voidSale, cashDay, closeCash, monthReport, planHas, addDeposit, voidDeposit, depositsOf, addCashMove, voidCashMove } from './domain/sales.ts';
import { listCustomers, customerDetail, saveCustomer, exportCustomer, anonymizeCustomer } from './domain/customers.ts';

type Env = { Variables: { user: User | null } };
type C = Context<Env>;
export interface AppOptions { secureCookies?: boolean; trustProxy?: boolean; publicHost?: string; staticRoot?: string; billing?: BillingProvider | null; mailer?: Mailer }
/** Painel bloqueado (teste encerrado, assinatura suspensa): só a tela de assinatura continua acessível. */
class Blocked extends Error { ctx: Ctx; constructor(ctx: Ctx) { super('blocked'); this.ctx = ctx; } }

export function createApp(db: Db, opts: AppOptions = {}) {
  const app = new Hono<Env>();
  // HTML e CSS comprimidos (gzip/br): páginas carregam mais rápido no 4G
  app.use('*', compress());
  // corpo de requisição limitado: nenhum formulário do sistema chega perto de 64 KB
  // exceção: o envio do logo e da capa (até 600 KB a foto, mais a moldura do multipart)
  const smallBody = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.text('Requisição grande demais.', 413) });
  const imageBody = bodyLimit({ maxSize: 700 * 1024, onError: (c) => c.text('Foto grande demais. Diminua a foto e tente de novo.', 413) });
  app.use('*', (c, next) => (c.req.method === 'POST' && /^\/app\/s\/[^/]+\/(pagina\/imagem|equipe\/[^/]+\/foto)$/.test(c.req.path) ? imageBody : smallBody)(c, next));
  if (opts.staticRoot) app.use('/static/*', serveStatic({ root: opts.staticRoot, rewriteRequestPath: (p) => p.replace(/^\/static/, ''), onFound: (_p, c) => {
    // CSS e JS levam ?v= (muda a cada publicação): podem ficar em cache por um ano. Imagens, um dia.
    c.header('Cache-Control', c.req.query('v') ? 'public, max-age=31536000, immutable' : /\.(jpg|png|webp|svg)$/.test(c.req.path) ? 'public, max-age=86400' : 'public, max-age=300');
  } }));

  /* ---------- segurança transversal ---------- */
  app.use('*', async (c, next) => {
    if (c.req.method === 'POST') {
      // CSRF: além de SameSite=Lax, recusa POST vindo de outra origem
      const origin = c.req.header('origin'), site = c.req.header('sec-fetch-site');
      const host = c.req.header('host');
      const protocol = opts.secureCookies ? 'https:' : new URL(c.req.url).protocol;
      // "Origin: null" é o que o navegador manda em páginas com Referrer-Policy no-referrer (a página da reserva do
      // cliente): só vale se o próprio navegador disser que o envio veio deste site (Sec-Fetch-Site: same-origin)
      const nullOk = origin === 'null' && site === 'same-origin';
      if ((origin !== undefined && !nullOk && origin !== protocol + '//' + host) || (site !== undefined && site !== 'same-origin' && site !== 'none')) return c.text('Origem não permitida.', 403);
    }
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    c.header('Cross-Origin-Opener-Policy', 'same-origin');
    // HTTPS obrigatório por 1 ano depois da primeira visita (só em produção, onde há HTTPS)
    if (opts.secureCookies) c.header('Strict-Transport-Security', 'max-age=31536000');
    if (!c.res.headers.get('Referrer-Policy')) c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; form-action 'self' https://wa.me https://api.whatsapp.com; frame-ancestors 'none'; base-uri 'none'");
  });
  // teto geral por IP: um robô não consegue martelar o site (arquivos estáticos e checagens de saúde ficam fora)
  app.use('*', async (c, next) => {
    const p = c.req.path;
    if (!/^\/(static|vivo|saude|favicon|robots|manifest|apple-touch)/.test(p)) rateLimit(`all:${ip(c)}`, 600, 60_000);
    await next();
  });
  app.use('*', async (c, next) => { c.set('user', await userFromSession(db, getCookie(c, 'sid'))); await next(); });

  const ip = (c: C) => {
    // atrás do proxy do Render (Cloudflare): o IP vem do cabeçalho que o cliente não consegue forjar; senão, o X-Forwarded-For
    if (opts.trustProxy) { const cf = c.req.header('cf-connecting-ip') || c.req.header('true-client-ip'); if (cf) return cf.trim(); const f = c.req.header('x-forwarded-for'); if (f) return f.split(',')[0].trim(); }
    try { return getConnInfo(c).remote.address ?? 'local'; } catch { return 'local'; }
  };
  const cookie = { httpOnly: true, sameSite: 'Lax' as const, secure: !!opts.secureCookies, path: '/' };
  // "Seus horários": o celular do cliente guarda os links das reservas (só neste aparelho, sem conta nem senha)
  const mineName = (slug: string) => 'r_' + slug.replace(/[^a-z0-9-]/g, '');
  const mineTokens = (c: C, slug: string) => (getCookie(c, mineName(slug)) || '').split('.').filter((t) => /^[A-Za-z0-9_-]{16,64}$/.test(t)).slice(0, 6);
  const setMine = (c: C, slug: string, list: string[]) => list.length
    ? setCookie(c, mineName(slug), list.slice(0, 6).join('.'), { ...cookie, path: `/b/${slug}`, maxAge: 180 * 86400 })
    : deleteCookie(c, mineName(slug), { path: `/b/${slug}` });
  const setSession = (c: C, token: string) => setCookie(c, 'sid', token, { ...cookie, maxAge: 30 * 86400 });
  type Flash = { ok?: string; err?: string };
  const go = (c: C, url: string, f?: Flash) => { if (f) setCookie(c, 'f', Buffer.from(JSON.stringify(f)).toString('base64url'), { ...cookie, maxAge: 60 }); return c.redirect(url, 303); };
  const takeFlash = (c: C): Flash => { const v = getCookie(c, 'f'); if (!v) return {}; deleteCookie(c, 'f', { path: '/' }); try { const o = JSON.parse(Buffer.from(v, 'base64url').toString()); return { ok: typeof o.ok === 'string' ? o.ok : undefined, err: typeof o.err === 'string' ? o.err.slice(0, 300) : undefined }; } catch { return {}; } };
  const form = async (c: C) => { const b = await c.req.parseBody({ all: true }); const o: Record<string, any> = {}; for (const [k, v] of Object.entries(b)) o[k] = Array.isArray(v) ? v.map(String) : String(v); return o; };
  /** Converte o editor de semana (o/a/b/pa/pb por dia) no formato de intervalos; aceita também d0..d6 em texto. */
  const hoursFromForm = (f: Record<string, any>) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => {
    if (f['d' + d] !== undefined) return [String(d), f['d' + d]];
    if (f['o' + d] !== '1') return [String(d), ''];
    const a = f['a' + d], b = f['b' + d], pa = f['pa' + d], pb = f['pb' + d];
    return [String(d), pa && pb ? `${a}-${pa}, ${pb}-${b}` : `${a}-${b}`];
  }));
  /** Destino depois de salvar: o onboarding manda "_next"; só aceita caminhos do próprio painel (sem redirecionamento aberto). */
  const nx = (ctx: Ctx, f: Record<string, any>, fallback: string) => { const n = String(f?._next ?? ''); return n.startsWith(`/app/s/${ctx.shop.slug}/`) && !n.includes('//') && !/[\r\n\\]/.test(n) ? n : fallback; };
  const host = (c: C) => opts.publicHost || c.req.header('host') || 'localhost';
  /** Endereço completo para links enviados fora do sistema (WhatsApp, e-mail). Em produção, PUBLIC_HOST evita depender do cabeçalho Host. */
  const abs = (c: C, path: string) => `${opts.publicHost || opts.secureCookies ? 'https' : new URL(c.req.url).protocol.replace(':', '')}://${host(c)}${path}`;

  const prov = opts.billing === undefined ? providerFromEnv(db) : opts.billing;
  const mailer = opts.mailer ?? mailerFromEnv();
  app.onError((e, c) => {
    if (e instanceof Blocked) return c.html(billingView.blockedPage(e.ctx, !!prov), 402);
    if (e instanceof AppError) {
      const back = c.req.header('referer');
      if (c.req.method === 'POST' && back && (c.req.path.startsWith('/app/') || (c.req.path.startsWith('/admin/') && !!c.get('user')?.is_platform_admin))) { try { const u = new URL(back); if (u.host === c.req.header('host')) return go(c as C, u.pathname + u.search, { err: e.message }); } catch { /* segue */ } }
      return c.html(site.errorPage(e.status, e.message), e.status as any);
    }
    console.error(e);
    return c.html(site.errorPage(500, 'Tente de novo em instantes.'), 500);
  });
  app.notFound((c) => c.html(site.errorPage(404, 'O endereço pode estar errado ou a página foi removida.'), 404));

  /* ---------- site da plataforma ---------- */
  // prévia da página inicial nova, para comparar com a atual (não aparece no Google)
  app.get('/novo', async (c) => {
    const plans = await activePlans(db);
    const defaultPlan = plans.find(plan => plan.id === 'profissional') ?? plans.find(plan => plan.max_professionals !== 1) ?? plans[0];
    return c.html(site.homeNovo({ billingOpen: !!prov, trialDays: defaultPlan?.trial_days ?? 0, user: !!c.get('user'), plans }));
  });
  app.get('/', async (c) => {
    const plans = await activePlans(db);
    const defaultPlan = plans.find(plan => plan.id === 'profissional') ?? plans.find(plan => plan.max_professionals !== 1) ?? plans[0];
    return c.html(site.homePage({ billingOpen: !!prov, trialDays: defaultPlan?.trial_days ?? 0, user: !!c.get('user'), plans }));
  });
  app.get('/entrar', (c) => c.get('user') ? c.redirect('/app') : c.html(site.loginPage({ ok: c.req.query('senha') === '1' ? 'Senha alterada. Entre com a senha nova.' : undefined })));

  /* recuperação de senha */
  // o link vai por e-mail: em produção sai sempre de PUBLIC_HOST, nunca do cabeçalho Host (que um atacante controla)
  const mailBase = (c: C) => opts.publicHost ? `https://${opts.publicHost}` : opts.secureCookies ? null : abs(c, '');
  /** Aviso ao dono e gerentes quando o cliente mexe na agenda pela página (sem bloquear a resposta ao cliente). */
  async function notifyShop(c: C, shop: any, what: 'novo' | 'remarcado' | 'cancelado', bookingId: string) {
    if (shop.notify_email === false) return;
    const base = mailBase(c); if (!base) return;
    try {
      const b = await db.tenant(shop.id, (q) => q.one(`select b.starts_at, coalesce(b.contact_name, c.name) customer, p.name pro,
          (select string_agg(i.name, ' + ' order by i.id) from booking_items i where i.booking_id = b.id) services
        from bookings b join customers c on c.id = b.customer_id join professionals p on p.id = b.professional_id where b.id = $1`, [bookingId]));
      if (!b) return;
      const L = toLocal(new Date(b.starts_at), shop.timezone), when = `${L.date.slice(8)}/${L.date.slice(5, 7)} às ${String(Math.floor(L.minutes / 60)).padStart(2, '0')}:${String(L.minutes % 60).padStart(2, '0')}`;
      const title = { novo: 'Novo horário pela página', remarcado: 'Cliente remarcou', cancelado: 'Cliente cancelou' }[what];
      const to = await db.system((q) => q.all(`select u.email from memberships m join users u on u.id = m.user_id where m.shop_id = $1 and m.role in ('owner','manager')`, [shop.id]));
      for (const r of to) void mailer.send({ to: r.email, subject: `${title}: ${b.customer}, ${when}`,
        text: `${title} na ${shop.name}.\n\n${b.customer} · ${b.services ?? ''} · ${when} com ${b.pro}${what === 'cancelado' ? '\nO horário já voltou a ficar livre na agenda.' : ''}\n\nVer no painel: ${base}/app/s/${shop.slug}/reserva/${bookingId}\n\nPara não receber estes avisos: Página pública → Avisar por e-mail.` }).catch((e) => console.error('aviso por e-mail falhou', e));
    } catch (e) { console.error('aviso por e-mail', e); }
  }
  app.get('/esqueci', (c) => c.html(site.forgotPage({})));
  app.post('/esqueci', async (c) => {
    const f = await form(c);
    try {
      const r = await requestPasswordReset(db, f.email, ip(c));
      if (r) {
        const base = mailBase(c);
        if (!base) console.error('PUBLIC_HOST não configurado: link de recuperação de senha não enviado.');
        // sem await: o tempo de resposta não revela se o e-mail tem conta
        else void mailer.send({ to: r.email, subject: `Sua senha no ${PLATFORM.name}`, text: `Olá, ${r.name.split(' ')[0]}.\n\nPara criar uma senha nova, abra o link abaixo. Ele vale por 1 hora e funciona uma vez só.\n\n${base}/redefinir/${r.token}\n\nSe não foi você que pediu, ignore este e-mail: sua senha continua a mesma.\n\n${PLATFORM.name}` }).catch((e) => console.error('e-mail falhou', e));
      }
      return c.html(site.forgotPage({ sent: true }));
    } catch (e) { if (e instanceof AppError) return c.html(site.forgotPage({ email: f.email, error: e.message }), e.status as any); throw e; }
  });
  app.get('/redefinir/:token', async (c) => {
    c.header('Referrer-Policy', 'no-referrer'); c.header('Cache-Control', 'no-store');
    const token = c.req.param('token');
    return c.html(site.resetPage({ token, valid: await resetTokenValid(db, token) }));
  });
  app.post('/redefinir/:token', async (c) => {
    c.header('Referrer-Policy', 'no-referrer'); c.header('Cache-Control', 'no-store');
    const token = c.req.param('token'), f = await form(c);
    try {
      rateLimit(`reset-use:${ip(c)}`, 20, 15 * 60_000);
      const u = await resetPassword(db, token, f.password, f.confirm);
      void mailer.send({ to: u.email, subject: `Sua senha do ${PLATFORM.name} foi alterada`, text: `Olá, ${u.name.split(' ')[0]}.\n\nA senha da sua conta acabou de ser alterada e todas as sessões abertas foram encerradas.\n\nSe não foi você, responda este e-mail ou use o formulário de contato do Cadeira.\n\n${PLATFORM.name}` }).catch((e) => console.error('e-mail falhou', e));
      deleteCookie(c, 'sid', { path: '/' });
      return c.redirect('/entrar?senha=1', 303);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      return c.html(site.resetPage({ token, valid: await resetTokenValid(db, token), error: e.message }), e.status as any);
    }
  });
  app.post('/entrar', async (c) => {
    const f = await form(c);
    try { setSession(c, await login(db, f.email, f.password, ip(c))); return go(c, '/app'); }
    catch (e) { if (e instanceof AppError) return c.html(site.loginPage({ email: f.email, error: e.message }), e.status as any); throw e; }
  });
  /** Dias de teste mostrados no cadastro: os do plano escolhido, ou os do plano padrão. */
  const signupTrial = async (planId?: string) => { const ps = await activePlans(db); return (ps.find((p) => p.id === planId) ?? ps.find((p) => p.id === 'profissional') ?? ps[0])?.trial_days ?? 0; };
  app.get('/criar-conta', async (c) => {
    const available = await db.system(q => q.one('select 1 from plans where active limit 1'));
    const plan = await activePlanById(db, c.req.query('plano'));
    const nicho = c.req.query('nicho'); // só pré-seleciona o tipo de negócio; o servidor valida de novo no envio
    return c.html(site.signupPage({ trialDays: await signupTrial(plan?.id), host: host(c), unavailable: !available, plan, v: isNiche(nicho) ? { niche: nicho } : undefined }), available ? 200 : 503);
  });
  app.post('/criar-conta', async (c) => {
    const f = await form(c);
    f.slug = slugify(String(f.slug || '')) || slugify(String(f.shopName || ''));
    const plan = await activePlanById(db, f.plano);
    try {
      rateLimit(`signup:${ip(c)}`, 5, 60 * 60_000);
      const { user, shop } = await signup(db, f, plan?.id);
      setSession(c, await createSession(db, user.id));
      return go(c, `/app/s/${shop.slug}/comecar`, { ok: 'welcome' });
    } catch (e) {
      if (e instanceof AppError) return c.html(site.signupPage({ trialDays: await signupTrial(plan?.id), v: { ...f, password: '' }, errors: (e.extra as any) ?? {}, error: e.message, host: host(c), unavailable: e.code === 'signup_paused', plan }), e.status as any);
      throw e;
    }
  });
  app.post('/sair', async (c) => { const t = getCookie(c, 'sid'); if (t) await logout(db, t); deleteCookie(c, 'sid', { path: '/' }); return c.redirect('/', 303); });

  /* ---------- painel do estabelecimento ---------- */
  app.use('/app/*', async (c, next) => { if (!c.get('user')) return c.redirect('/entrar'); await next(); });
  app.get('/app', async (c) => {
    const shops = await shopsOf(db, c.get('user')!.id);
    return shops.length === 1 ? c.redirect(`/app/s/${shops[0].slug}`) : c.html(site.choosePage(shops));
  });
  const ctxOf = async (c: C) => {
    const ctx = await contextFor(db, c.get('user')!, c.req.param('slug')!);
    ctx.ent = entitlement(await loadSub(db, ctx.shop.id), ctx.shop.is_demo);
    if (!ctx.ent.ok && !/\/assinatura(\/|$)|\/menu$/.test(c.req.path)) throw new Blocked(ctx);
    return ctx;
  };
  const today = (ctx: Ctx) => toLocal(clock.now(), ctx.shop.timezone).date;
  const P = (path: string) => `/app/s/:slug${path}`;

  app.get(P(''), async (c) => {
    const ctx = await ctxOf(c), date = today(ctx);
    const day = await agendaDay(db, ctx, date);
    const svcs = await listServices(db, ctx.shop.id, true);
    const shortest = [...svcs].sort((a, b) => a.duration_min - b.duration_min)[0];
    const nextFree = shortest ? await db.tenant(ctx.shop.id, async (q) => Promise.all(day.pros.map(async (p: any) => {
      const av = await availability(q, ctx.shop, { date, serviceIds: [shortest.id], professionalId: p.id, staff: true });
      return { name: p.name, time: av.slots[0]?.time ?? null };
    }))) : [];
    let checklist = null;
    if (!ctx.shop.published && can(ctx, 'page.manage')) {
      const acts = new Set((await db.tenant(ctx.shop.id, (q) => q.all('select distinct action from audit_log'))).map((r) => r.action));
      const b = `/app/s/${ctx.shop.slug}`;
      checklist = [
        { label: 'Conferir o horário de funcionamento', done: acts.has('hours.updated'), href: `${b}/comecar?passo=1` },
        { label: 'Ajustar serviços e preços', done: acts.has('service.updated') || acts.has('service.created') || acts.has('services.reviewed'), href: `${b}/comecar?passo=2` },
        { label: 'Cadastrar a equipe e as comissões', done: acts.has('professional.updated') || acts.has('professional.created'), href: `${b}/comecar?passo=3` },
        { label: 'Escolher a aparência da página', done: acts.has('page.updated'), href: `${b}/comecar?passo=4` },
        { label: 'Publicar a página de agendamento', done: false, href: `${b}/comecar?passo=5` },
      ];
    }
    const recent = await recentOnline(db, ctx);
    const { since } = await unseenOnline(db, ctx);
    await markOnlineSeen(db, ctx);
    return c.html(panel.todayPage(ctx, { date, day, nextFree, checklist, recent, since }, takeFlash(c)));
  });
  // contador de horários novos marcados pelo link (o painel consulta a cada minuto)
  app.get(P('/novos.json'), async (c) => { const ctx = await ctxOf(c); c.header('Cache-Control', 'no-store'); return c.json({ n: (await unseenOnline(db, ctx)).n }); });
  app.get(P('/menu'), async (c) => c.html(panel.menuPage(await ctxOf(c), takeFlash(c))));
  app.get(P('/senha'), async (c) => c.html(panel.passwordPage(await ctxOf(c), takeFlash(c))));
  app.post(P('/senha'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c);
    rateLimit(`senha:${ctx.user.id}`, 10, 15 * 60_000);
    try { await changePassword(db, ctx.user, getCookie(c, 'sid') || '', f.current, f.password, f.confirm); }
    catch (e) { if (e instanceof AppError) return go(c, `/app/s/${ctx.shop.slug}/senha`, { err: e.message }); throw e; }
    return go(c, `/app/s/${ctx.shop.slug}/menu`, { ok: 'password' });
  });

  app.get(P('/agenda'), async (c) => {
    const ctx = await ctxOf(c);
    let date = c.req.query('date') || today(ctx);
    if (!isDate(date)) date = today(ctx);
    // faixa da semana (segunda a domingo) com o número de horários de cada dia
    const wd = new Date(date + 'T12:00:00Z').getUTCDay(), monday = addDays(date, -((wd + 6) % 7)), tz = ctx.shop.timezone;
    const all = can(ctx, 'agenda.all');
    const rows = await db.tenant(ctx.shop.id, (q) => q.all(`select starts_at from bookings where status <> 'cancelled' and starts_at >= $1 and starts_at < $2 ${all ? '' : 'and professional_id = $3'}`,
      all ? [localToUtc(monday, 0, tz), localToUtc(addDays(monday, 7), 0, tz)] : [localToUtc(monday, 0, tz), localToUtc(addDays(monday, 7), 0, tz), ctx.professionalId]));
    const week = Array.from({ length: 7 }, (_, i) => { const d = addDays(monday, i); return { date: d, n: rows.filter((r) => toLocal(new Date(r.starts_at), tz).date === d).length }; });
    return c.html(panel.agendaPage(ctx, date, await agendaDay(db, ctx, date), takeFlash(c), week));
  });
  app.get(P('/reserva/:id'), async (c) => {
    const ctx = await ctxOf(c), id = c.req.param('id')!;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
    const b = await db.tenant(ctx.shop.id, async (q) => {
      const b = await q.one('select b.id, b.professional_id, b.customer_id, b.starts_at, b.ends_at, b.duration_min, b.price_cents, b.status, b.source, b.cancel_reason, b.contact_name, b.reminded_at, b.client_confirmed_at, c.name customer, c.phone, p.name pro_name from bookings b join customers c on c.id = b.customer_id join professionals p on p.id = b.professional_id where b.id = $1', [id]);
      if (!b || (!can(ctx, 'agenda.all') && b.professional_id !== ctx.professionalId)) return null;
      const v = await q.one(`select count(*) filter (where status = 'completed')::int visits, max(starts_at) filter (where status = 'completed' and id <> $2) last_visit from bookings where customer_id = $1`, [b.customer_id, b.id]);
      b.visits = v?.visits ?? 0; b.last_visit = v?.last_visit ?? null;
      const order = await q.all('select id from professionals where active order by sort, name');
      b.pro_color = panel.proColor(order, b.professional_id);
      b.items = await q.all('select name, price_cents, duration_min from booking_items where booking_id = $1', [id]);
      b.services = b.items.map((i: any) => i.name).join(' + ');
      b.events = await q.all('select from_status, to_status, actor, actor_user_id, note, at from booking_events where booking_id = $1 order by at, id', [id]);
      return b;
    });
    if (!b) throw notFound('Agendamento não encontrado.');
    b.cashOn = can(ctx, 'sales.create') && await planHas(db, ctx.shop.id, 'caixa');
    b.deposits = b.cashOn ? await depositsOf(db, ctx, b.id) : [];
    b.paidSale = b.cashOn ? !!(await db.tenant(ctx.shop.id, (q) => q.one(`select 1 from sales where booking_id = $1 and status = 'paid'`, [b.id]))) : false;
    const names = await db.system((q) => q.all('select id, name from users where id = any($1::uuid[])', [b.events.map((e: any) => e.actor_user_id).filter(Boolean)]));
    b.events.forEach((e: any) => { e.actor_name = names.find((n) => n.id === e.actor_user_id)?.name.split(' ')[0]; });
    return c.html(panel.bookingPage(ctx, b, takeFlash(c)));
  });
  // mudar o horário (cliente ligou pedindo): mesma duração e preço, outro dia/hora e, para quem vê a agenda de todos, outro profissional
  app.get(P('/reserva/:id/mudar'), async (c) => {
    const ctx = await ctxOf(c), id = c.req.param('id')!;
    const d = c.req.query('d') || '', p = c.req.query('p') || undefined;
    let date = isDate(d) ? d : today(ctx);
    let r = await staffMoveOptions(db, ctx, id, date, p);
    // sem dia escolhido: abre no dia do próprio horário
    const own = toLocal(new Date(r.booking.starts_at), ctx.shop.timezone).date;
    if (!isDate(d) && own !== date && own >= today(ctx)) { date = own; r = await staffMoveOptions(db, ctx, id, date, p); }
    const pros = can(ctx, 'agenda.all') ? await listPros(db, ctx.shop.id, true) : [];
    return c.html(panel.movePage(ctx, { booking: r.booking, date, pid: r.professionalId, pros, slots: r.slots }, takeFlash(c)));
  });
  app.post(P('/reserva/:id/mudar'), async (c) => {
    const ctx = await ctxOf(c), id = c.req.param('id')!, f = await form(c);
    await rescheduleByStaff(db, ctx, id, f.t, f.p || undefined);
    return go(c, `/app/s/${ctx.shop.slug}/reserva/${id}`, { ok: 'moved' });
  });
  app.post(P('/reserva/:id/status'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c), id = c.req.param('id')!;
    await changeStatus(db, ctx, id, f.to, f.note);
    // atendido: segue direto para a comanda, para registrar o pagamento (pode voltar sem receber)
    if (f.to === 'completed' && can(ctx, 'sales.create')) return go(c, `/app/s/${ctx.shop.slug}/caixa/comanda?booking=${id}`, { ok: 'status' });
    return go(c, f.back === 'hoje' ? `/app/s/${ctx.shop.slug}` : `/app/s/${ctx.shop.slug}/reserva/${id}`, { ok: 'status' });
  });

  // Novo horário: a consulta de horários vai por POST, para nome e WhatsApp do cliente não ficarem no endereço (histórico, link copiado)
  const novoPage = async (c: C, q: { s: string[]; p?: string; date?: string; name?: string; phone?: string; ask: boolean }) => {
    const ctx = await ctxOf(c);
    const services = await listServices(db, ctx.shop.id, true);
    const allPros = await listPros(db, ctx.shop.id, true);
    const pros = can(ctx, 'agenda.all') ? allPros : allPros.filter((p) => p.id === ctx.professionalId);
    const s = q.s;
    const [pickedName, pickedPhone] = splitPick(q.name || '', q.phone || '');
    const sel = { s, p: q.p || (can(ctx, 'agenda.all') ? 'any' : ctx.professionalId || ''), date: q.date && isDate(q.date) ? q.date : today(ctx), name: pickedName, phone: pickedPhone };
    const customers = await db.tenant(ctx.shop.id, (qq) => qq.all('select c.name, c.phone from customers c order by (select max(starts_at) from bookings b where b.customer_id = c.id) desc nulls last limit 300'));
    let slots = null, qt = null, err: string | undefined;
    if (s.length && q.ask) {
      try { const av = await db.tenant(ctx.shop.id, (qq) => availability(qq, ctx.shop, { date: sel.date, serviceIds: s, professionalId: sel.p, staff: true })); slots = av.slots; qt = av; }
      catch (e) { if (e instanceof AppError) err = e.message; else throw e; }
    } else if (q.ask) err = 'Escolha ao menos um serviço.';
    const fl = takeFlash(c);
    return c.html(panel.newBookingPage(ctx, { services, pros, customers, sel, slots, quote: qt }, { ...fl, err: err ?? fl.err }));
  };
  app.get(P('/novo'), (c) => novoPage(c, { s: c.req.queries('s') ?? [], p: c.req.query('p'), date: c.req.query('date'), ask: false }));
  app.post(P('/novo/horarios'), async (c) => { const f = await form(c); return novoPage(c, { s: ([] as string[]).concat(f.s ?? []), p: f.p, date: f.date, name: f.name, phone: f.phone, ask: true }); });
  app.post(P('/novo'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c);
    const [name, phone] = splitPick(f.name ?? '', f.phone ?? '');
    const r = await createBooking(db, ctx.shop, { serviceIds: [].concat(f.s ?? []), professionalId: f.p, startsAt: f.startsAt, name, phone }, { kind: 'staff', ctx });
    return go(c, `/app/s/${ctx.shop.slug}/reserva/${r.booking.id}`, { ok: 'booked' });
  });

  /* lembretes (contra faltas): a barbearia manda pelo próprio WhatsApp, com o link para o cliente confirmar, remarcar ou cancelar */
  app.get(P('/lembretes'), async (c) => {
    const ctx = await ctxOf(c);
    let date = c.req.query('date') || addDays(today(ctx), 1); if (!isDate(date)) date = addDays(today(ctx), 1);
    return c.html(panel.remindersPage(ctx, date, today(ctx), await remindersFor(db, ctx, date), takeFlash(c)));
  });
  app.post(P('/lembretes/:id'), async (c) => {
    const ctx = await ctxOf(c);
    const r = await markReminded(db, ctx, c.req.param('id')!);
    const text = reminderText(ctx.shop, r, abs(c, `/b/${ctx.shop.slug}/reserva/${r.token}`));
    return c.redirect(`https://wa.me/${waNumber(r.phone)}?text=${encodeURIComponent(text)}`, 303);
  });
  // depois do atendimento: pede a avaliação no Google pelo WhatsApp da equipe (o link vem de Página pública)
  app.post(P('/reserva/:id/avaliacao'), async (c) => {
    const ctx = await ctxOf(c);
    const r = await markReviewRequested(db, ctx, c.req.param('id')!);
    return c.redirect(`https://wa.me/${waNumber(r.phone)}?text=${encodeURIComponent(reviewText(ctx.shop, r.customer))}`, 303);
  });

  /* serviços */
  app.get(P('/servicos'), async (c) => { const ctx = await ctxOf(c); must(ctx, 'catalog.manage'); return c.html(panel.servicesPage(ctx, await listServices(db, ctx.shop.id), takeFlash(c))); });
  app.post(P('/servicos'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await saveService(db, ctx, null, f); return go(c, nx(ctx, f, `/app/s/${ctx.shop.slug}/servicos`), { ok: 'created' }); });
  app.post(P('/servicos/:id'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await saveService(db, ctx, c.req.param('id')!, f); return go(c, nx(ctx, f, `/app/s/${ctx.shop.slug}/servicos`), { ok: 'saved' }); });
  app.post(P('/servicos/:id/arquivar'), async (c) => { const ctx = await ctxOf(c); await setServiceActive(db, ctx, c.req.param('id')!, false); return go(c, `/app/s/${ctx.shop.slug}/servicos`, { ok: 'archived' }); });
  app.post(P('/servicos/:id/reativar'), async (c) => { const ctx = await ctxOf(c); await setServiceActive(db, ctx, c.req.param('id')!, true); return go(c, `/app/s/${ctx.shop.slug}/servicos`, { ok: 'restored' }); });

  /* equipe */
  app.get(P('/equipe'), async (c) => {
    const ctx = await ctxOf(c); must(ctx, 'team.manage');
    const [pros, hours] = [await listPros(db, ctx.shop.id), await getHours(db, ctx.shop.id)];
    const members = can(ctx, 'access.manage') ? await db.system((q) => q.all('select u.name, u.email, m.role, p.name pro_name from memberships m join users u on u.id = m.user_id left join professionals p on p.id = m.professional_id where m.shop_id = $1 order by m.created_at', [ctx.shop.id])) : [];
    const plan = await db.system((q) => q.one('select p.name, p.max_professionals from saas_subscriptions s join plans p on p.id = s.plan_id where s.shop_id = $1', [ctx.shop.id]));
    return c.html(panel.teamPage(ctx, { pros, hours, members, plan, photos: await proPhotoVersions(db, ctx.shop.id) }, takeFlash(c)));
  });
  app.post(P('/equipe'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await savePro(db, ctx, null, f); return go(c, nx(ctx, f, `/app/s/${ctx.shop.slug}/equipe`), { ok: 'created' }); });
  app.post(P('/equipe/acesso'), async (c) => { const ctx = await ctxOf(c); await grantStaffAccess(db, ctx, await form(c)); return go(c, `/app/s/${ctx.shop.slug}/equipe`, { ok: 'access' }); });
  app.post(P('/equipe/:id'), async (c) => { const ctx = await ctxOf(c); await savePro(db, ctx, c.req.param('id')!, await form(c)); return go(c, `/app/s/${ctx.shop.slug}/equipe`, { ok: 'saved' }); });
  app.post(P('/equipe/:id/desativar'), async (c) => { const ctx = await ctxOf(c); await setProActive(db, ctx, c.req.param('id')!, false); return go(c, `/app/s/${ctx.shop.slug}/equipe`, { ok: 'saved' }); });
  app.post(P('/equipe/:id/ativar'), async (c) => { const ctx = await ctxOf(c); await setProActive(db, ctx, c.req.param('id')!, true); return go(c, `/app/s/${ctx.shop.slug}/equipe`, { ok: 'saved' }); });
  // foto do profissional: multipart, tipo conferido pelos bytes (mesmo filtro de origem de todo POST)
  app.post(P('/equipe/:id/foto'), async (c) => {
    const ctx = await ctxOf(c); must(ctx, 'team.manage');
    const b = await c.req.parseBody(), id = c.req.param('id')!;
    await saveProPhoto(db, ctx, id, b.file);
    return go(c, `/app/s/${ctx.shop.slug}/equipe#p-${id}`, { ok: 'saved' });
  });
  app.post(P('/equipe/:id/foto/remover'), async (c) => { const ctx = await ctxOf(c), id = c.req.param('id')!; await removeProPhoto(db, ctx, id); return go(c, `/app/s/${ctx.shop.slug}/equipe#p-${id}`, { ok: 'saved' }); });
  app.post(P('/equipe/:id/escala'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c), id = c.req.param('id')!;
    await saveHours(db, ctx, id, hoursFromForm(f), f.useShop === '1');
    return go(c, `/app/s/${ctx.shop.slug}/equipe#p-${id}`, { ok: 'saved' });
  });

  /* horários e bloqueios */
  app.get(P('/horarios'), async (c) => {
    const ctx = await ctxOf(c); must(ctx, 'catalog.manage');
    return c.html(panel.hoursPage(ctx, { hours: await getHours(db, ctx.shop.id), off: await upcomingTimeOff(db, ctx.shop.id), pros: await listPros(db, ctx.shop.id, true), today: today(ctx) }, takeFlash(c)));
  });
  app.post(P('/horarios'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await saveHours(db, ctx, null, hoursFromForm(f)); return go(c, nx(ctx, f, `/app/s/${ctx.shop.slug}/horarios`), { ok: 'saved' }); });
  app.post(P('/horarios/bloqueios'), async (c) => { const ctx = await ctxOf(c); await addTimeOff(db, ctx, await form(c)); return go(c, `/app/s/${ctx.shop.slug}/horarios#bloqueio`, { ok: 'blocked' }); });
  app.post(P('/horarios/bloqueios/:id/remover'), async (c) => { const ctx = await ctxOf(c); await removeTimeOff(db, ctx, c.req.param('id')!); return go(c, `/app/s/${ctx.shop.slug}/horarios#bloqueio`, { ok: 'unblocked' }); });

  /* página pública */
  app.get(P('/pagina'), async (c) => { const ctx = await ctxOf(c); must(ctx, 'page.manage'); return c.html(panel.pageSettings(ctx, takeFlash(c), `${host(c)}/b/${ctx.shop.slug}`, abs(c, `/b/${ctx.shop.slug}`), await imageVersions(db, ctx.shop.id))); });
  app.post(P('/pagina'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c);
    const [preset, accent] = String(f.theme || '').split(':');
    await savePage(db, ctx, { ...f, preset, accent });
    return go(c, nx(ctx, f, `/app/s/${ctx.shop.slug}/pagina`), { ok: 'saved' });
  });
  app.post(P('/pagina/publicar'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await setPublished(db, ctx, true); return go(c, nx(ctx, f, `/app/s/${ctx.shop.slug}/pagina`), { ok: 'published' }); });
  app.post(P('/pagina/avisos'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c); must(ctx, 'page.manage');
    const on = f.on === '1';
    await db.tenant(ctx.shop.id, async (q) => {
      await q.exec('update shops set notify_email = $2 where id = $1', [ctx.shop.id, on]);
      await q.exec(`insert into audit_log (shop_id, user_id, action, entity, entity_id, meta) values ($1,$2,'page.notify_updated','shop',$3,$4)`, [ctx.shop.id, ctx.user.id, ctx.shop.id, JSON.stringify({ on })]);
    });
    return go(c, `/app/s/${ctx.shop.slug}/pagina`, { ok: 'saved' });
  });
  // tipo de negócio: muda só o vocabulário; os serviços cadastrados ficam como estão
  app.post(P('/pagina/nicho'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await setNiche(db, ctx, f.niche); return go(c, nx(ctx, f, `/app/s/${ctx.shop.slug}/pagina`), { ok: 'saved' }); });
  // logo e capa: multipart (o mesmo filtro de origem de todo POST vale aqui); o tipo é conferido pelos bytes
  app.post(P('/pagina/imagem'), async (c) => {
    const ctx = await ctxOf(c); must(ctx, 'page.manage');
    const b = await c.req.parseBody();
    await saveImage(db, ctx, b.kind, b.file);
    return go(c, `/app/s/${ctx.shop.slug}/pagina#imagens`, { ok: 'saved' });
  });
  // cartaz para imprimir com o QR Code do link de agendamento
  app.get(P('/pagina/cartaz'), async (c) => {
    const ctx = await ctxOf(c); must(ctx, 'page.manage');
    const url = abs(c, `/b/${ctx.shop.slug}`);
    const svg = await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } });
    return c.html(String(panel.posterPage(ctx.shop, url, svg)));
  });
  app.post(P('/pagina/imagem/remover'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await removeImage(db, ctx, f.kind); return go(c, `/app/s/${ctx.shop.slug}/pagina#imagens`, { ok: 'saved' }); });
  app.post(P('/pagina/despublicar'), async (c) => { const ctx = await ctxOf(c); await setPublished(db, ctx, false); return go(c, `/app/s/${ctx.shop.slug}/pagina`, { ok: 'unpublished' }); });

  /* ---------- página pública de cada estabelecimento ---------- */
  async function loadShop(c: C) {
    const shop = await publicShop(db, c.req.param('slug')!);
    if (!shop) throw notFound('Página de agendamento não encontrada.');
    if (!shop.published) {
      const u = c.get('user');
      const member = u && (await db.system((q) => q.one('select 1 from memberships where shop_id = $1 and user_id = $2', [shop.id, u.id])));
      if (!member) return null;
    }
    const [services, pros, hours] = await db.tenant(shop.id, async (q) => [
      await q.all('select id, name, description, duration_min, price_cents, main from services where active order by sort, name'),
      await q.all('select p.id, p.name, p.title, extract(epoch from ph.updated_at)::bigint photo_v from professionals p left join professional_photos ph on ph.professional_id = p.id where p.active order by p.sort, p.name'),
      await q.all('select professional_id, weekday, start_min, end_min from working_hours order by weekday, start_min'),
    ]);
    const ent = entitlement(await loadSub(db, shop.id), shop.is_demo);
    const images = await imageVersions(db, shop.id);
    return { shop, services, pros, hours, ent, images } as shopView.ShopData & { ent: Entitlement };
  }
  function calendarWindow(shop: shopView.ShopData['shop'], focus?: string) {
    const today = toLocal(clock.now(), shop.timezone).date;
    const limit = shop.policy.max_days_ahead;
    const day = focus && isDate(focus) ? (Date.parse(focus) - Date.parse(today)) / 86_400_000 : 0;
    const offset = day >= 0 && day <= limit ? Math.floor(day / 14) * 14 : 0;
    return {
      from: addDays(today, offset), days: Math.min(14, limit - offset + 1),
      previous: offset > 0 ? addDays(today, offset - 14) : undefined,
      next: offset + 14 <= limit ? addDays(today, offset + 14) : undefined,
    };
  }
  async function flowData(d: shopView.ShopData, sel: shopView.Sel & { pro?: boolean }) {
    const out: any = {};
    const selected = [...new Set(sel.s)];
    sel.s = selected.filter(id => d.services.some(x => x.id === id));
    if (!sel.s.length || sel.s.length > 5 || sel.s.length !== selected.length) {
      out.error = sel.s.length !== selected.length ? 'Um dos serviços saiu do cardápio. Confira sua seleção.'
        : sel.s.length > 5 ? 'Escolha até 5 serviços por reserva.' : sel.pro ? 'Escolha ao menos um serviço para continuar.' : undefined;
      sel.pro = false; sel.p = undefined; sel.t = undefined;
      return out;
    }
    if (!sel.p && !sel.pro) return out;
    out.quote = await db.tenant(d.shop.id, (q) => quote(q, sel.s));
    if (sel.p && sel.p !== 'any' && !d.pros.some((p) => p.id === sel.p)) {
      sel.p = undefined; sel.t = undefined; sel.pro = true;
      out.error = 'Esse profissional não está disponível. Escolha outro.';
    }
    if (sel.p && (!sel.t)) {
      const window = calendarWindow(d.shop, sel.d);
      const r = await db.tenant(d.shop.id, (q) => availabilityRange(q, d.shop, { from: window.from, days: window.days, serviceIds: sel.s, professionalId: sel.p! }));
      out.window = window;
      out.days = r.days.map(x => ({ date: x.date, open: x.open, n: x.slots.length }));
      const day = r.days.find(x => x.date === sel.d && x.slots.length) ?? r.days.find(x => x.slots.length) ?? r.days[0];
      sel.d = day.date; out.slots = day.slots;
    }
    return out;
  }
  const readSel = (c: C): shopView.Sel & { pro?: boolean } => ({ s: c.req.queries('s') ?? [], p: c.req.query('p') || undefined, d: c.req.query('d') || undefined, t: c.req.query('t') || undefined, pro: c.req.query('pro') === '1' });

  // logo e capa da página: só de estabelecimento publicado (ou da demonstração), como a própria página.
  // Antes de publicar, a equipe ainda vê (para a pré-visualização), mas sem cache compartilhado.
  // foto de cada profissional: mesmas regras de acesso e cache do logo e da capa
  app.get('/b/:slug/foto/:id', async (c) => {
    const id = c.req.param('id'), shop = isUuid(id) && await publicShop(db, c.req.param('slug'));
    if (!shop) throw notFound('Foto não encontrada.');
    const open = shop.published || shop.is_demo;
    if (!open) {
      const u = c.get('user');
      const member = u && (await db.system((q) => q.one('select 1 from memberships where shop_id = $1 and user_id = $2', [shop.id, u.id])));
      if (!member) throw notFound('Foto não encontrada.');
    }
    const img = await loadProPhoto(db, shop.id, id);
    if (!img) throw notFound('Foto não encontrada.');
    const fresh = c.req.query('v') === String(img.v);
    return c.body(img.bytes as Uint8Array<ArrayBuffer>, 200, {
      'Content-Type': img.mime, 'Content-Length': String(img.bytes.length), 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline',
      'Cache-Control': !open ? 'private, no-store' : fresh ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    });
  });
  app.get('/b/:slug/img/:kind', async (c) => {
    const kind = kindFromPath(c.req.param('kind'));
    const shop = kind && await publicShop(db, c.req.param('slug'));
    if (!kind || !shop) throw notFound('Imagem não encontrada.');
    const open = shop.published || shop.is_demo;
    if (!open) {
      const u = c.get('user');
      const member = u && (await db.system((q) => q.one('select 1 from memberships where shop_id = $1 and user_id = $2', [shop.id, u.id])));
      if (!member) throw notFound('Imagem não encontrada.');
    }
    const img = await loadImage(db, shop.id, kind);
    if (!img) throw notFound('Imagem não encontrada.');
    // com ?v= igual à versão atual o endereço muda a cada troca de foto: pode ficar em cache por um ano
    const fresh = c.req.query('v') === String(img.v);
    return c.body(img.bytes as Uint8Array<ArrayBuffer>, 200, {
      'Content-Type': img.mime, 'Content-Length': String(img.bytes.length), 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline',
      'Cache-Control': !open ? 'private, no-store' : fresh ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    });
  });
  app.get('/b/:slug', async (c) => {
    rateLimit(`view:${ip(c)}`, 240, 60_000); // página pública calcula agenda: limita abuso
    const d = await loadShop(c);
    if (!d) return c.html(shopView.notPublished(c.req.param('slug')), 404);
    if (!(d as any).ent.ok) return c.html(shopView.unavailable(d.shop), 503);
    const sel = readSel(c);
    if (sel.t && Number.isNaN(Date.parse(sel.t))) sel.t = undefined;
    const extra = await flowData(d, sel);
    if (sel.t) {
      // horário escolhido: confere se ainda está livre antes de pedir os dados
      const date = toLocal(new Date(sel.t), d.shop.timezone).date;
      const av = await db.tenant(d.shop.id, (q) => availability(q, d.shop, { date, serviceIds: sel.s, professionalId: sel.p || 'any' }));
      if (!av.slots.some((x) => x.startsAt === new Date(sel.t!).toISOString())) {
        sel.t = undefined; sel.d = date;
        Object.assign(extra, await flowData(d, sel), { error: 'Esse horário acabou de ser ocupado. Escolha outro.' });
      }
    }
    let mine: any[] = [];
    const tokens = !sel.s.length ? mineTokens(c, d.shop.slug) : [];
    if (tokens.length) {
      c.header('Cache-Control', 'private, no-store');
      const now = clock.now().getTime(), keep: string[] = [];
      for (const tk of tokens) { const b = await findByToken(db, d.shop, tk); if (b && ['pending', 'confirmed'].includes(b.status) && new Date(b.ends_at).getTime() > now) { keep.push(tk); mine.push({ ...b, token: tk }); } }
      if (keep.length !== tokens.length) setMine(c, d.shop.slug, keep);
      mine.sort((x, y) => new Date(x.starts_at).getTime() - new Date(y.starts_at).getTime());
    }
    return c.html(shopView.bookingFlow(d, sel, { ...extra, mine, url: abs(c, `/b/${d.shop.slug}`) }));
  });
  app.post('/b/:slug/reservar', async (c) => {
    const d = await loadShop(c);
    if (!d) throw notFound();
    if (!(d as any).ent.ok) return c.html(shopView.unavailable(d.shop), 503); // bloqueio também no servidor, não só na tela
    const f = await form(c);
    const sel: shopView.Sel = { s: [].concat(f.s ?? []), p: f.p, t: f.t && !Number.isNaN(Date.parse(f.t)) ? f.t : undefined };
    if (f.website) return c.text('Não foi possível concluir.', 400); // armadilha para robôs
    try {
      rateLimit(`book:${ip(c)}:${d.shop.id}`, 6, 10 * 60_000);
      const r = await createBooking(db, d.shop, { serviceIds: sel.s, professionalId: sel.p, startsAt: f.t, name: f.name, phone: f.phone, requestKey: /^[\w-]{16,64}$/.test(String(f.k ?? '')) ? f.k : undefined }, { kind: 'customer' });
      void notifyShop(c, d.shop, 'novo', r.booking.id);
      return c.redirect(`/b/${d.shop.slug}/reserva/${r.token}?novo=1`, 303);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      if (e.code === 'slot_unavailable') {
        // toque duplo / reenvio do MESMO formulário: reconhecido pela chave aleatória daquele formulário
        // (telefone + horário não basta: outra pessoa poderia saber e cairia na reserva alheia)
        const k = typeof f.k === 'string' && /^[\w-]{16,64}$/.test(f.k) ? f.k : '';
        const mine = k ? await db.tenant(d.shop.id, (q) => q.one(`select id from bookings where request_key = $1 and status in ('pending','confirmed')`, [sha256(k)])) : null;
        if (mine) return c.redirect(`/b/${d.shop.slug}/reserva/${manageToken(await linkSecret(db), mine.id)}?novo=1`, 303);
        sel.d = toLocal(new Date(f.t), d.shop.timezone).date; sel.t = undefined;
        const extra = await flowData(d, sel);
        return c.html(shopView.bookingFlow(d, sel, { ...extra, error: e.message }), 409);
      }
      const extra = await flowData(d, { ...sel, t: undefined }).catch(() => ({}));
      return c.html(shopView.bookingFlow(d, sel, { quote: (extra as any).quote, error: e.message, form: { name: f.name ?? '', phone: f.phone ?? '' } }), e.status as any);
    }
  });
  app.get('/b/:slug/reserva/:token', async (c) => {
    const shop = await publicShop(db, c.req.param('slug'));
    if (!shop) throw notFound();
    const b = await findByToken(db, shop, c.req.param('token'));
    if (!b) throw notFound('Reserva não encontrada.');
    const d = await shopDataAny(shop);
    c.header('Referrer-Policy', 'no-referrer');
    c.header('Cache-Control', 'no-store');
    { const tk = c.req.param('token'), list = mineTokens(c, shop.slug); if (b.status !== 'cancelled' && list[0] !== tk) setMine(c, shop.slug, [tk, ...list.filter((t) => t !== tk)]); }
    const move = c.req.query('remarcar') === '1' && b.canChange ? await moveData(shop, b, c.req.query('d')) : undefined;
    const q = c.req.query('ok');
    return c.html(shopView.managePage(d, b, c.req.param('token'), { url: abs(c, `/b/${d.shop.slug}/reserva/${c.req.param('token')}`), fresh: c.req.query('novo') === '1', cancelled: c.req.query('cancelado') === '1', confirmed: q === 'confirmado', moved: q === 'remarcado', move }));
  });
  /** Dias e horários livres para remarcar (mesmo profissional, mesma duração). */
  async function moveData(shop: any, b: any, d?: string) {
    const ent = entitlement(await loadSub(db, shop.id), shop.is_demo);
    if (!ent.ok) return { blocked: true, days: [], slots: [], d: '' };
    const own = toLocal(new Date(b.starts_at), shop.timezone).date;
    const focus = d || own, window = calendarWindow(shop, focus);
    const r = await rescheduleOptions(db, shop, b, window.from, window.days);
    const current = new Date(b.starts_at).toISOString();
    for (const x of r.days) x.slots = x.slots.filter((s) => s.startsAt !== current);
    const days = r.days.map(x => ({ date: x.date, open: x.open, n: x.slots.length }));
    const day = r.days.find(x => x.date === focus) ?? r.days.find(x => x.slots.length) ?? r.days[0];
    return { blocked: false, days, d: day.date, slots: day.slots, window };
  }
  app.post('/b/:slug/reserva/:token/confirmar', async (c) => {
    const shop = await publicShop(db, c.req.param('slug'));
    if (!shop) throw notFound();
    const token = c.req.param('token');
    rateLimit(`manage:${ip(c)}`, 30, 10 * 60_000);
    try { await confirmByCustomer(db, shop, token); }
    catch (e) {
      if (!(e instanceof AppError)) throw e;
      const b = await findByToken(db, shop, token); if (!b) throw e;
      return c.html(shopView.managePage(await shopDataAny(shop), b, token, { error: e.message }), e.status as any);
    }
    return c.redirect(`/b/${shop.slug}/reserva/${token}?ok=confirmado`, 303);
  });
  app.post('/b/:slug/reserva/:token/remarcar', async (c) => {
    const shop = await publicShop(db, c.req.param('slug'));
    if (!shop) throw notFound();
    const token = c.req.param('token'), f = await form(c);
    rateLimit(`manage:${ip(c)}`, 30, 10 * 60_000);
    try {
      if (!entitlement(await loadSub(db, shop.id), shop.is_demo).ok) throw new AppError(503, 'unavailable', `A remarcação online está indisponível agora. Fale com ${words(shop.niche).a}.`);
      const result = await rescheduleByCustomer(db, shop, token, f.t);
      if (result.changed) void notifyShop(c, shop, 'remarcado', result.id);
      else return c.redirect(`/b/${shop.slug}/reserva/${token}`, 303);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      const b = await findByToken(db, shop, token); if (!b) throw e;
      const day = f.t && !Number.isNaN(Date.parse(f.t)) ? toLocal(new Date(f.t), shop.timezone).date : undefined;
      return c.html(shopView.managePage(await shopDataAny(shop), b, token, { error: e.message, move: b.canChange ? await moveData(shop, b, day) : undefined }), e.status as any);
    }
    return c.redirect(`/b/${shop.slug}/reserva/${token}?ok=remarcado`, 303);
  });
  app.post('/b/:slug/reserva/:token/cancelar', async (c) => {
    const shop = await publicShop(db, c.req.param('slug'));
    if (!shop) throw notFound();
    const token = c.req.param('token');
    rateLimit(`cancel:${ip(c)}`, 20, 10 * 60_000);
    try {
      const id = await cancelByCustomer(db, shop, token);
      if (id) void notifyShop(c, shop, 'cancelado', id);
    }
    catch (e) {
      if (!(e instanceof AppError)) throw e;
      const b = await findByToken(db, shop, token); if (!b) throw e;
      return c.html(shopView.managePage(await shopDataAny(shop), b, token, { error: e.message }), e.status as any);
    }
    return c.redirect(`/b/${shop.slug}/reserva/${token}?cancelado=1`, 303);
  });
  async function shopDataAny(shop: any): Promise<shopView.ShopData> {
    const [services, pros, hours] = await db.tenant(shop.id, async (q) => [[], [], await q.all('select professional_id, weekday, start_min, end_min from working_hours order by weekday, start_min')]);
    return { shop, services, pros, hours, images: await imageVersions(db, shop.id) };
  }

  /* ---------- caixa ---------- */
  // recursos por plano: caixa (Intermediário e Completo) e financeiro (Completo). Conferido no servidor.
  const planGate = (feature: string, plano: string, oque: string) => async (c: C, next: () => Promise<void>) => {
    const ctx = await ctxOf(c);
    if (await planHas(db, ctx.shop.id, feature)) return next();
    // "Atendido" leva para a comanda: sem caixa no plano, volta para o Hoje com o atendimento registrado
    if (c.req.method === 'GET' && c.req.path.endsWith('/caixa/comanda')) return go(c, `/app/s/${ctx.shop.slug}`, { ok: 'status' });
    if (c.req.method !== 'GET') throw new AppError(403, 'plan', `${oque} faz parte do plano ${plano}.`);
    return c.html(panel.upgradePage(ctx, oque, plano), 403);
  };
  app.use(P('/caixa'), planGate('caixa', 'Intermediário', 'O caixa com comandas'));
  app.use(P('/caixa/*'), planGate('caixa', 'Intermediário', 'O caixa com comandas'));
  // plano Intermediário: tem comissões mas não o financeiro completo; o link Financeiro leva às comissões da equipe
  app.use(P('/financeiro'), async (c, next) => {
    const ctx = await ctxOf(c);
    if (c.req.method === 'GET' && !(await planHas(db, ctx.shop.id, 'relatorios')) && (await planHas(db, ctx.shop.id, 'comissoes'))) return c.redirect(`/app/s/${ctx.shop.slug}/comissoes${c.req.query('mes') ? '?mes=' + encodeURIComponent(c.req.query('mes')!) : ''}`);
    return next();
  });
  app.use(P('/financeiro'), planGate('relatorios', 'Completo', 'O financeiro do mês'));
  app.get(P('/caixa'), async (c) => {
    const ctx = await ctxOf(c);
    let day = c.req.query('date') || today(ctx); if (!isDate(day)) day = today(ctx);
    return c.html(ops.cashPage(ctx, day, await cashDay(db, ctx, day), takeFlash(c)));
  });
  app.get(P('/caixa/comanda'), async (c) => {
    const ctx = await ctxOf(c);
    return c.html(ops.checkoutPage(ctx, await checkoutData(db, ctx, c.req.query('booking') || undefined), takeFlash(c)));
  });
  app.post(P('/caixa/comanda'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c);
    await createSale(db, ctx, f);
    return go(c, can(ctx, 'cash.view') ? `/app/s/${ctx.shop.slug}/caixa` : `/app/s/${ctx.shop.slug}`, { ok: 'sale' });
  });
  app.post(P('/caixa/venda/:id/estornar'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await voidSale(db, ctx, c.req.param('id')!, f.reason ?? ''); return go(c, `/app/s/${ctx.shop.slug}/caixa`, { ok: 'sale_void' }); });
  // sinal pago antes do atendimento (entra no caixa de hoje e é abatido na comanda)
  app.post(P('/caixa/sinal'), async (c) => { const ctx = await ctxOf(c), f = await form(c); const id = String(f.bookingId || ''); await addDeposit(db, ctx, id, f); return go(c, `/app/s/${ctx.shop.slug}/reserva/${id}`, { ok: 'deposit' }); });
  app.post(P('/caixa/sinal/:id/devolver'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await voidDeposit(db, ctx, c.req.param('id')!, f); const back = /^[0-9a-f-]{36}$/i.test(String(f.bookingId || '')) ? `/app/s/${ctx.shop.slug}/reserva/${f.bookingId}` : `/app/s/${ctx.shop.slug}/caixa`; return go(c, back, { ok: 'deposit_void' }); });
  // gaveta: troco inicial, reforço, despesa e sangria (só no dia de hoje, antes de fechar)
  app.post(P('/caixa/movimento'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await addCashMove(db, ctx, f); return go(c, `/app/s/${ctx.shop.slug}/caixa`, { ok: 'cash_move' }); });
  app.post(P('/caixa/movimento/:id/desfazer'), async (c) => { const ctx = await ctxOf(c); await voidCashMove(db, ctx, c.req.param('id')!); return go(c, `/app/s/${ctx.shop.slug}/caixa`, { ok: 'cash_move_void' }); });
  app.post(P('/caixa/fechar'), async (c) => { const ctx = await ctxOf(c), f = await form(c); await closeCash(db, ctx, f.day, f.counted, f.note, f.expected); return go(c, `/app/s/${ctx.shop.slug}/caixa?date=${f.day}`, { ok: 'cash_closed' }); });
  const monthOf = (c: C, ctx: Ctx) => { const m = c.req.query('mes') || ''; return /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : today(ctx).slice(0, 7); };
  app.get(P('/financeiro'), async (c) => {
    const ctx = await ctxOf(c); must(ctx, 'reports.view');
    return c.html(ops.reportPage(ctx, await monthReport(db, ctx, monthOf(c, ctx)), await planHas(db, ctx.shop.id, 'comissoes'), takeFlash(c)));
  });
  app.get(P('/comissoes'), async (c) => {
    const ctx = await ctxOf(c);
    if (can(ctx, 'reports.view')) {
      if (await planHas(db, ctx.shop.id, 'relatorios')) return c.redirect(`/app/s/${ctx.shop.slug}/financeiro`);
      return c.html(ops.teamCommissionsPage(ctx, await monthReport(db, ctx, monthOf(c, ctx)), await planHas(db, ctx.shop.id, 'comissoes'), takeFlash(c)));
    }
    if (!ctx.professionalId || ctx.role !== 'barber') throw notFound(); // "Só a dele" vale para o barbeiro; recepção não vê comissão
    return c.html(ops.myCommissionsPage(ctx, await monthReport(db, ctx, monthOf(c, ctx), ctx.professionalId), await planHas(db, ctx.shop.id, 'comissoes'), takeFlash(c)));
  });

  /* ---------- clientes ---------- */
  app.get(P('/clientes'), async (c) => { const ctx = await ctxOf(c); return c.html(ops.customersPage(ctx, { ...(await listCustomers(db, ctx, { q: c.req.query('q'), filtro: c.req.query('filtro') })), bookUrl: abs(c, `/b/${ctx.shop.slug}`) }, takeFlash(c))); });
  app.get(P('/clientes/:id'), async (c) => { const ctx = await ctxOf(c); return c.html(ops.customerPage(ctx, await customerDetail(db, ctx, c.req.param('id')!), takeFlash(c))); });
  app.post(P('/clientes/:id'), async (c) => { const ctx = await ctxOf(c); await saveCustomer(db, ctx, c.req.param('id')!, await form(c)); return go(c, `/app/s/${ctx.shop.slug}/clientes/${c.req.param('id')}`, { ok: 'customer_saved' }); });
  app.get(P('/clientes/:id/exportar'), async (c) => {
    const ctx = await ctxOf(c);
    const data = await exportCustomer(db, ctx, c.req.param('id')!);
    c.header('Content-Disposition', `attachment; filename="cliente-${c.req.param('id')!.slice(0, 8)}.json"`);
    c.header('Cache-Control', 'no-store');
    return c.json(data);
  });
  app.post(P('/clientes/:id/apagar'), async (c) => { const ctx = await ctxOf(c); await anonymizeCustomer(db, ctx, c.req.param('id')!); return go(c, `/app/s/${ctx.shop.slug}/clientes`, { ok: 'customer_deleted' }); });

  /* ---------- primeiros passos ---------- */
  app.get(P('/comecar'), async (c) => {
    const ctx = await ctxOf(c); must(ctx, 'page.manage');
    const step = Math.min(5, Math.max(1, Number(c.req.query('passo')) || 1));
    const acts = new Set((await db.tenant(ctx.shop.id, (q) => q.all('select distinct action from audit_log'))).map((r) => r.action));
    const done = [acts.has('hours.updated'), acts.has('service.updated') || acts.has('service.created') || acts.has('services.reviewed'), acts.has('professional.created') || acts.has('professional.updated'), acts.has('page.updated'), ctx.shop.published];
    return c.html(ops.onboardingPage(ctx, step, { done, hours: await getHours(db, ctx.shop.id), services: await listServices(db, ctx.shop.id), pros: await listPros(db, ctx.shop.id), url: `${host(c)}/b/${ctx.shop.slug}` }, takeFlash(c)));
  });
  app.post(P('/comecar/servicos'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c);
    const list = (k: string) => ([] as string[]).concat(f[k] ?? []);
    const ids = list('id'), names = list('name'), durs = list('duration'), prices = list('price');
    await saveServicesBulk(db, ctx, ids.map((id, i) => ({ id, name: names[i] ?? '', duration: durs[i] ?? '', price: prices[i] ?? '' })));
    return go(c, `/app/s/${ctx.shop.slug}/comecar?passo=3`, { ok: 'saved' });
  });

  /* ---------- assinatura da barbearia (dono) ---------- */
  app.get(P('/assinatura'), async (c) => {
    const ctx = await ctxOf(c); must(ctx, 'billing.manage');
    const sub = await loadSub(db, ctx.shop.id);
    if (!sub) throw notFound();
    return c.html(billingView.billingPage(ctx, { sub, plans: await activePlans(db), payments: await paymentsOf(db, ctx.shop.id), provider: prov?.id ?? null, returning: c.req.query('retorno') === '1' }, takeFlash(c)));
  });
  app.post(P('/assinatura/contratar'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c);
    const doc = digits(f.document);
    if (prov?.id === 'asaas' && !/^(\d{11}|\d{14})$/.test(doc)) throw new AppError(422, 'invalid', 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).');
    const url = await startCheckout(db, prov, ctx, String(f.plan || ''), { document: doc || undefined });
    return c.redirect(url, 303);
  });
  app.post(P('/assinatura/trocar'), async (c) => {
    const ctx = await ctxOf(c), f = await form(c);
    const r = await changePlan(db, ctx, String(f.plan || ''));
    return go(c, `/app/s/${ctx.shop.slug}/assinatura`, { ok: r === 'scheduled' ? 'plan_scheduled' : 'plan_changed' });
  });
  app.post(P('/assinatura/cancelar'), async (c) => { const ctx = await ctxOf(c); await cancelSubscription(db, ctx); return go(c, `/app/s/${ctx.shop.slug}/assinatura`, { ok: 'sub_canceled' }); });
  app.post(P('/assinatura/retomar'), async (c) => { const ctx = await ctxOf(c); await resumeSubscription(db, ctx); return go(c, `/app/s/${ctx.shop.slug}/assinatura`, { ok: 'sub_resumed' }); });

  /* ---------- avisos do provedor de pagamento ---------- */
  app.post('/webhooks/billing/:provider', async (c) => {
    if (!prov || c.req.param('provider') !== prov.id) return c.json({ ok: false }, 404);
    rateLimit(`webhook:${ip(c)}`, 600, 60_000);
    const raw = await c.req.text();
    const headers = Object.fromEntries([...c.req.raw.headers.entries()].map(([k, v]) => [k.toLowerCase(), v]));
    const r = await handleWebhook(db, prov, headers, raw);
    return c.json({ ok: r.status === 200, result: r.result }, r.status as any);
  });

  /* ---------- página de pagamento de TESTE (só com o simulador) ---------- */
  if (prov?.id === 'sandbox') {
    const sb = prov as ReturnType<typeof import('./billing/providers.ts').sandboxProvider>;
    const chargeInfo = (id: string) => db.system((q) => q.one(`select c.id, c.amount_cents, c.status, s.slug, s.name from sandbox_charges c join saas_payments p on p.provider = 'sandbox' and p.provider_payment_id = c.id join shops s on s.id = p.shop_id where c.id = $1`, [id]));
    app.get('/sandbox/pagar/:id', async (c) => {
      const ch = await chargeInfo(c.req.param('id'));
      if (!ch) throw notFound();
      return c.html(site.sandboxCheckout(ch));
    });
    app.post('/sandbox/pagar/:id/:result', async (c) => {
      const ch = await chargeInfo(c.req.param('id'));
      const result = c.req.param('result') as any;
      if (!ch || !['confirmed', 'failed'].includes(result)) throw notFound();
      // o simulador age como o provedor: muda a cobrança e chama nosso webhook com assinatura válida
      const body = await sb.settle(ch.id, result);
      await handleWebhook(db, sb, { 'x-sandbox-signature': sb.sign(body) }, body);
      return c.redirect(`/app/s/${ch.slug}/assinatura?retorno=1`, 303);
    });
  }

  /* ---------- administração da plataforma ---------- */
  // admin: só administrador; com a verificação em 2 etapas ligada, a sessão precisa ter passado pelo código
  const adminGate = async (c: C, next: () => Promise<void>) => {
    const u = c.get('user'); admin.mustAdmin(u);
    if (u.mfa_on && !u.mfa_ok && c.req.path !== '/admin/verificar') return c.redirect('/admin/verificar', 303);
    await next();
  };
  app.use('/admin/*', adminGate);
  app.use('/admin', adminGate);
  app.get('/admin/verificar', (c) => { const u = c.get('user')!; if (!u.mfa_on || u.mfa_ok) return c.redirect('/admin', 303); return c.html(adminView.verifyPage(u, takeFlash(c))); });
  app.post('/admin/verificar', async (c) => {
    try { await mfaVerifySession(db, c.get('user')!, getCookie(c, 'sid') || '', (await form(c)).code); }
    catch (e) { if (e instanceof AppError) return go(c, '/admin/verificar', { err: e.message }); throw e; }
    return c.redirect('/admin', 303);
  });
  const securityView = async (c: C, extra: { setup?: boolean; codes?: string[] } = {}) => {
    const u = c.get('user')!, st = await mfaState(db, u.id);
    const secret = extra.setup ? st.pendingSecret : null;
    const qr = secret ? await QRCode.toString(otpauthUrl(secret, u.email), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) : '';
    c.header('Cache-Control', 'no-store');
    return c.html(adminView.securityPage({ ...u, mfa_on: st.enabled }, { enabled: st.enabled, recoveryLeft: st.recoveryLeft, setup: secret ? { secret, qr } : undefined, codes: extra.codes }, takeFlash(c)));
  };
  app.get('/admin/seguranca', async (c) => { const st = await mfaState(db, c.get('user')!.id); return securityView(c, { setup: !st.enabled && !!st.pendingSecret }); });
  app.post('/admin/seguranca/comecar', async (c) => { await mfaStart(db, c.get('user')!); return c.redirect('/admin/seguranca', 303); });
  app.post('/admin/seguranca/ativar', async (c) => {
    let codes: string[];
    try { codes = await mfaEnable(db, c.get('user')!, getCookie(c, 'sid') || '', (await form(c)).code); }
    catch (e) { if (e instanceof AppError) return go(c, '/admin/seguranca', { err: e.message }); throw e; }
    return securityView(c, { codes });
  });
  app.post('/admin/seguranca/desativar', async (c) => {
    try { await mfaDisable(db, c.get('user')!, getCookie(c, 'sid') || '', (await form(c)).code); }
    catch (e) { if (e instanceof AppError) return go(c, '/admin/seguranca', { err: e.message }); throw e; }
    return go(c, '/admin/seguranca', { ok: 'saved' });
  });
  const adminGo = (c: C, url: string, f: Flash) => go(c, url, f);
  // cópia de segurança completa para baixar (só administrador; fica registrado quem baixou)
  app.get('/admin/backup', (c) => c.html(adminView.backupPage(c.get('user')!, takeFlash(c))));
  app.post('/admin/backup', async (c) => {
    const f = await form(c), pass = String(f.senha || '');
    if (pass.length < 10) throw new AppError(422, 'weak', 'Escolha uma senha de pelo menos 10 caracteres para trancar o backup.');
    if (pass !== String(f.confirmar || '')) throw new AppError(422, 'mismatch', 'As duas senhas do backup não são iguais.');
    const u = c.get('user')!, { gz: plain, counts } = await exportAll(db), gz = encryptBackup(plain, pass);
    await db.system((q) => q.exec(`insert into audit_log (user_id, action, entity, meta) values ($1,'admin.backup_downloaded','database',$2)`, [u.id, JSON.stringify({ bytes: gz.length, shops: counts.shops ?? 0 })]));
    const name = `cadeira-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.trancado`;
    return c.body(gz as unknown as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  });
  app.get('/admin', async (c) => c.html(adminView.overview(c.get('user')!, await admin.metrics(db), takeFlash(c))));
  app.get('/admin/barbearias', async (c) => { const q = { q: c.req.query('q') || '', status: c.req.query('status') || '' }; return c.html(adminView.shopsPage(c.get('user')!, await admin.listShops(db, q), q, takeFlash(c))); });
  app.get('/admin/barbearias/:id', async (c) => c.html(adminView.shopPage(c.get('user')!, await admin.shopDetail(db, c.req.param('id')), takeFlash(c))));
  app.post('/admin/barbearias/:id/senha', async (c) => {
    const f = await form(c), id = c.req.param('id');
    if (f.confirmar !== '1') return c.text('Confirme a troca de senha.', 422);
    const r = await admin.setTemporaryPassword(db, c.get('user')!, id, f.user);
    const shop = (await admin.shopDetail(db, id)).shop;
    c.header('Cache-Control', 'no-store');
    return c.html(adminView.newPasswordPage(c.get('user')!, shop, r, abs(c, '/entrar')));
  });
  app.post('/admin/barbearias/:id/pix', async (c) => { const id = c.req.param('id'); const r = await admin.registerPixPayment(db, c.get('user')!, id, await form(c)); void r; return adminGo(c, `/admin/barbearias/${id}`, { ok: 'pix' }); });
  app.post('/admin/barbearias/:id/plano', async (c) => { const id = c.req.param('id'); await admin.changePlan(db, c.get('user')!, id, (await form(c)).plan); return adminGo(c, `/admin/barbearias/${id}`, { ok: 'plan_changed' }); });
  app.post('/admin/barbearias/:id/suspender', async (c) => { const id = c.req.param('id'); if ((await form(c)).confirmar !== '1') return c.text('Confirme a suspensão.', 422); await admin.suspendAccess(db, c.get('user')!, id); return adminGo(c, `/admin/barbearias/${id}`, { ok: 'suspended' }); });
  app.post('/admin/barbearias/:id/estender', async (c) => { const f = await form(c); await admin.extendTrial(db, c.get('user')!, c.req.param('id'), Number(f.days)); return adminGo(c, `/admin/barbearias/${c.req.param('id')}`, { ok: 'saved' }); });
  app.get('/admin/planos', async (c) => c.html(adminView.plansPage(c.get('user')!, await admin.allPlans(db), await admin.getSettings(db), takeFlash(c))));
  app.post('/admin/planos/:id', async (c) => { await admin.savePlan(db, c.get('user')!, c.req.param('id'), await form(c)); return adminGo(c, '/admin/planos', { ok: 'saved' }); });
  app.post('/admin/configuracoes', async (c) => { await admin.saveSettings(db, c.get('user')!, await form(c)); return adminGo(c, '/admin/planos', { ok: 'saved' }); });
  app.get('/admin/cobrancas', async (c) => c.html(adminView.eventsPage(c.get('user')!, await admin.billingEvents(db), takeFlash(c), Boolean(prov))));
  app.post('/admin/conciliar', async (c) => { if (!prov) return c.html(adminView.eventsPage(c.get('user')!, await admin.billingEvents(db), { error: 'Conciliação indisponível. Configure o provedor de cobrança para consultar os pagamentos.' }, false), 503); const n = await reconcile(db, prov); await db.system((q) => q.exec(`insert into audit_log (user_id, action, meta) values ($1,'admin.reconcile',$2)`, [c.get('user')!.id, JSON.stringify({ updated: n })])); return adminGo(c, '/admin/cobrancas', { ok: 'saved' }); });
  app.get('/admin/suporte', async (c) => c.html(adminView.supportPage(c.get('user')!, await db.system((q) => q.all('select * from contact_messages order by handled_at nulls first, created_at desc limit 200')), takeFlash(c))));
  app.post('/admin/suporte/:id/respondida', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) throw notFound();
    await db.system(async (q) => { await q.exec('update contact_messages set handled_at = now() where id = $1 and handled_at is null', [id]); await q.exec(`insert into audit_log (user_id, action, entity, entity_id) values ($1,'admin.message_handled','contact_message',$2)`, [c.get('user')!.id, String(id)]); });
    return adminGo(c, '/admin/suporte', { ok: 'saved' });
  });
  app.get('/admin/auditoria', async (c) => c.html(adminView.auditPage(c.get('user')!, await admin.platformAudit(db))));

  // "ver exemplo": leva à barbearia de demonstração se ela existir; senão, aos planos (nunca a uma página quebrada)
  app.get('/exemplo', async (c) => {
    const d = await db.system((q) => q.one(`select slug from shops where is_demo and published order by created_at limit 1`));
    return c.redirect(d ? `/b/${d.slug}` : '/planos', 302);
  });
  // painel instalável no celular (tela inicial, sem barra do navegador)
  app.get('/manifest.webmanifest', (c) => c.body(JSON.stringify({
    name: PLATFORM.name, short_name: PLATFORM.name, description: 'Agenda, caixa e clientes do seu negócio.', lang: 'pt-BR',
    start_url: '/app', scope: '/', display: 'standalone', background_color: '#FFFFFF', theme_color: '#17130F',
    icons: [
      { src: '/static/img/icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/static/img/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/static/img/icone-mascara-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }), 200, { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=86400' }));
  // buscadores: só o site e as páginas públicas das barbearias; painel, links de reserva e de senha ficam de fora
  const siteOrigin = (c: C) => { const host = c.req.header('host') || 'localhost'; return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https'}://${host}`; };
  app.get('/robots.txt', (c) => c.text(`User-agent: *\nDisallow: /app/\nDisallow: /admin/\nDisallow: /sandbox/\nDisallow: /redefinir/\nDisallow: /b/*/reserva/\nSitemap: ${siteOrigin(c)}/sitemap.xml\n`, 200, { 'cache-control': 'public, max-age=86400' }));
  // mapa do site para o Google: páginas comerciais e as páginas públicas das barbearias publicadas (sem a demonstração)
  app.get('/sitemap.xml', async (c) => {
    const o = siteOrigin(c);
    const shops = await db.system((q) => q.all(`select slug from shops where published and not is_demo order by slug limit 5000`));
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const url = (p: string, at?: any) => `<url><loc>${esc(o + p)}</loc>${at ? `<lastmod>${new Date(at).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`;
    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/planos', '/contato', '/termos', '/privacidade'].map((p) => url(p)).join('')}${shops.map((s) => url('/b/' + s.slug)).join('')}</urlset>`;
    return c.body(body, 200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
  });
  app.get('/favicon.ico', (c) => c.body(ICON_SVG, 200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' }));

  /* ---------- contato, termos, privacidade, saúde ---------- */
  app.get('/contato', (c) => c.html(site.contactPage({ sent: c.req.query('enviado') === '1', user: !!c.get('user') })));
  app.post('/contato', async (c) => {
    const f = await form(c);
    if (f.site) return c.redirect('/contato?enviado=1', 303); // robô: finge sucesso
    const v = { name: String(f.name ?? '').trim(), email: String(f.email ?? '').trim().toLowerCase(), phone: digits(f.phone).slice(0, 13), shop: String(f.shop ?? '').trim().slice(0, 80), message: String(f.message ?? '').trim() };
    const err = v.name.length < 2 ? 'Informe seu nome.' : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email) || v.email.length > 120 ? 'Informe um e-mail válido.' : v.message.length < 5 ? 'Escreva a mensagem.' : v.message.length > 2000 ? 'Mensagem muito longa (até 2000 caracteres).' : '';
    if (err) return c.html(site.contactPage({ error: err, v: { ...v }, user: !!c.get('user') }), 422);
    try { rateLimit(`contact:${ip(c)}`, 5, 60 * 60_000); } catch (e) { if (e instanceof AppError) return c.html(site.contactPage({ error: e.message, v, user: !!c.get('user') }), 429); throw e; }
    await db.system(q => q.exec('insert into contact_messages (name,email,phone,shop_name,message,notify_to) values ($1,$2,$3,$4,$5,$6)',
      [v.name.slice(0, 80), v.email, v.phone, v.shop, v.message, process.env.SUPPORT_EMAIL || null]));
    void deliverSupportNotices(db, mailer).catch(() => console.error('Fila de avisos de suporte indisponível.'));
    return c.redirect('/contato?enviado=1', 303);
  });
  app.get('/termos', (c) => c.html(site.termsPage(!!c.get('user'))));
  app.get('/privacidade', (c) => c.html(site.privacyPage(!!c.get('user'))));
  // verificação de saúde para a hospedagem (sem dados sensíveis)
  // só mantém o servidor acordado, sem tocar no banco (o banco grátis do Neon dorme quando ninguém usa)
  app.get('/vivo', (c) => c.text('ok'));
  // /saude responde sem tocar no banco: o Render e o Docker checam a cada 30 s e o banco grátis do Neon precisa poder dormir
  app.get('/saude', (c) => c.json({ ok: true }));
  // checagem completa, com o banco (use para conferir manualmente)
  app.get('/saude/banco', async (c) => { await db.system((q) => q.one('select 1 ok')); return c.json({ ok: true, banco: true }); });

  /* ---------- páginas de cada nicho no site (a home continua focada em barbearia) ---------- */
  for (const n of NICHES) if (n !== 'barbearia') app.get(`/${n}`, async (c) => {
    const plans = await activePlans(db);
    const trialDays = (plans.find((p) => p.id === 'profissional') ?? plans.find((p) => p.max_professionals !== 1) ?? plans[0])?.trial_days ?? 0;
    return c.html(site.nichePage(n, { trialDays, user: !!c.get('user'), plans, billingOpen: !!prov }));
  });

  /* ---------- planos no site ---------- */
  app.get('/planos', async (c) => c.html(site.plansPage(await activePlans(db), !!c.get('user'), !!prov)));

  return app;
}
export { digits };
