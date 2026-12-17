import { BRAND, h, raw, doc, ICON, Safe, ASSET_V } from './html.ts';
import type { Shop } from '../domain/accounts.ts';
import { resolveTheme, themeVars } from '../domain/themes.ts';
import { PLATFORM, brl, fmtPhone, hhmm, toLocal, clock, addDays, newToken } from '../lib/core.ts';
import { dayLabel } from './panel.ts';
import { words } from '../domain/niches.ts';

const DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DOWL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const initials = (n: string) => n.normalize('NFD').replace(/\p{M}/gu, '').replace(/&/g, ' ').split(/\s+/).filter((w) => w.length > 1 || /[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** images: versão (epoch do updated_at) do logo e da capa enviados; ausente = sem imagem. */
export interface ShopData { shop: Shop; services: any[]; pros: any[]; hours: any[]; images?: { logo?: number; cover?: number } }
const waLink = (phone: string) => `https://wa.me/${phone.length <= 11 ? '55' + phone : phone}`;
const mapsLink = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** Prévia ao compartilhar o link (WhatsApp, Instagram) e dados estruturados para o Google (tipo schema.org do nicho: HairSalon, NailSalon...). */
function meta(d: ShopData, url: string) {
  const s = d.shop, desc = s.description || `Agende seu horário na ${s.name}.`;
  const wd = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const ld = {
    '@context': 'https://schema.org', '@type': words(s.niche).schema, name: s.name, url, description: desc,
    ...(s.address ? { address: s.address } : {}),
    ...(s.phone ? { telephone: '+' + (s.phone.length <= 11 ? '55' + s.phone : s.phone) } : {}),
    openingHoursSpecification: d.hours.filter((x) => !x.professional_id).map((x) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: wd[x.weekday], opens: hhmm(x.start_min), closes: hhmm(x.end_min) })),
  };
  // "<" escapado: um nome com "</script>" não fecha o bloco
  const json = JSON.stringify(ld).replace(/</g, '\\u003c');
  return h`<meta property="og:type" content="website"><meta property="og:title" content="${s.name}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${url}"><meta property="og:locale" content="pt_BR">
<link rel="canonical" href="${url}"><script type="application/ld+json">${raw(json)}</script>`;
}

function frame(d: ShopData, title: string, main: Safe, opts: { noindex?: boolean; url?: string } = {}) {
  const s = d.shop, t = resolveTheme(s.theme);
  const nowL = toLocal(clock.now(), s.timezone);
  const shopH = d.hours.filter((x) => !x.professional_id);
  const today = shopH.filter((x) => x.weekday === nowL.weekday);
  const openNow = today.find((x) => nowL.minutes >= x.start_min && nowL.minutes < x.end_min);
  let status: Safe;
  if (openNow) status = h`<span class="open">Aberto agora</span> · até ${hhmm(openNow.end_min)}`;
  else {
    const later = today.find((x) => x.start_min > nowL.minutes);
    if (later && today.some((x) => x.end_min <= nowL.minutes)) status = h`<span class="closed">Em pausa</span> · volta às ${hhmm(later.start_min)}`;
    else {
      let nx: Safe = h``;
      for (let i = 0; i < 8; i++) { const wd = (nowL.weekday + i) % 7; const iv = shopH.filter((x) => x.weekday === wd && (i > 0 || x.start_min > nowL.minutes)); if (iv.length) { nx = h` · abre ${i === 0 ? 'hoje' : i === 1 ? 'amanhã' : DOWL[wd].toLowerCase()} às ${hhmm(iv[0].start_min)}`; break; } }
      status = h`<span class="closed">Fechado</span>${nx}`;
    }
  }
  const img = d.images ?? {};
  const phone = s.phone ? fmtPhone(s.phone.replace(/^55(?=\d{10,11}$)/, '')) : '';
  // seções da lateral só entram quando têm conteúdo (nada de título sozinho)
  const info: Safe[] = [];
  if (shopH.length) info.push(h`<section class="si-hours"><h2>Horários</h2><dl class="hours">${[1, 2, 3, 4, 5, 6, 0].map((wd) => { const iv = shopH.filter((x) => x.weekday === wd), on = wd === nowL.weekday ? 'today' : ''; return h`<dt class="${on}">${DOWL[wd]}${on ? h`<span class="sr"> (hoje)</span>` : ''}</dt><dd class="${on} ${iv.length ? '' : 'off'}">${iv.length ? iv.map((x) => `${hhmm(x.start_min)}–${hhmm(x.end_min)}`).join(', ') : 'Fechado'}</dd>`; })}</dl></section>`);
  if (s.address) info.push(h`<section class="si-addr"><h2>Endereço</h2><p>${s.address}</p><p><a class="lnk" href="${mapsLink(s.address)}" target="_blank" rel="noopener">${ICON.pin} Abrir no mapa</a></p></section>`);
  if (s.phone || s.instagram) info.push(h`<section class="si-contact"><h2>Contato</h2>
      ${s.phone ? h`<p><a class="lnk" href="${waLink(s.phone)}" target="_blank" rel="noopener">${BRAND.whatsapp} WhatsApp <span class="sel">${phone}</span></a></p>` : ''}
      ${s.instagram ? h`<p><a class="lnk" href="https://instagram.com/${s.instagram}" target="_blank" rel="noopener">${BRAND.instagram} @${s.instagram}</a></p>` : ''}
    </section>`);
  const body = h`
  ${s.is_demo ? h`<div class="demo-note">${words(s.niche).Shop} de demonstração do ${PLATFORM.name}. Os agendamentos feitos aqui são de teste.</div>` : ''}
  <header class="sh-head">
    <button class="modo-btn" type="button" data-modo-btn hidden aria-label="Mudar para o modo escuro"><svg class="lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg><svg class="sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
    <div class="sh-cover ${img.cover ? 'photo' : 'band'}">${img.cover ? h`<img src="/b/${s.slug}/img/capa?v=${img.cover}" alt="" width="1600" height="600" fetchpriority="high">` : ''}</div>
    <div class="wrap sh-id">
      <a class="mono ${img.logo ? 'has-logo' : ''}" href="/b/${s.slug}">${img.logo ? h`<img src="/b/${s.slug}/img/logo?v=${img.logo}" alt="" width="96" height="96">` : h`<span aria-hidden="true">${initials(s.name)}</span>`}<span class="sr">Início da página da ${s.name}</span></a>
      <div class="sh-name">
        <h1>${s.name}</h1>
        ${s.description ? h`<p class="sh-desc">${s.description}</p>` : ''}
        <p class="sh-meta"><span class="sh-status">${status}</span>${s.address ? h`<a class="sh-addr" href="${mapsLink(s.address)}" target="_blank" rel="noopener">${ICON.pin}<span>${s.address}</span></a>` : ''}</p>
      </div>
      ${s.phone || s.instagram ? h`<p class="sh-quick">
        ${s.phone ? h`<a class="qbtn" href="${waLink(s.phone)}" target="_blank" rel="noopener">${BRAND.whatsapp} WhatsApp</a>` : ''}
        ${s.instagram ? h`<a class="qbtn" href="https://instagram.com/${s.instagram}" target="_blank" rel="noopener">${BRAND.instagram} Instagram</a>` : ''}
      </p>` : ''}
    </div>
  </header>
  <div class="wrap sh-grid ${info.length ? '' : 'solo'}">
  <main class="sh-main" id="conteudo">${main}</main>
  ${info.length ? h`<aside class="sh-info" aria-label="Informações">${info}</aside>` : ''}
  </div>
  <footer class="sh-foot"><div class="wrap"><p class="powered">Agendamento por <a href="/">${PLATFORM.name}</a></p></div></footer>`;
  return doc({ title, body, css: ['shop.css'], scripts: ['forms.js'], fonts: [t.preset.fonts], style: themeVars(s.theme), bodyClass: `t-${t.id}`, desc: s.description || `Agende seu horário na ${s.name}.`,
    noindex: opts.noindex || s.is_demo, head: raw(`<meta name="color-scheme" content="light dark"><meta name="darkreader-lock"><script src="/static/modo.js?v=${ASSET_V}"></script>${opts.url && !opts.noindex ? meta(d, opts.url).s : ''}`) });
}

export function unavailable(shop: Pick<Shop, 'name' | 'niche'>) {
  return doc({ title: shop.name, css: ['site.css'], body: h`<main class="center-msg" id="conteudo"><h1>${shop.name}</h1><p>O agendamento online está temporariamente indisponível. Fale direto com ${words(shop.niche).a} para marcar seu horário.</p></main>` });
}
export function notPublished(name: string) {
  return doc({ title: name, css: ['site.css'], body: h`<main class="center-msg" id="conteudo"><h1>${name}</h1><p>Esta página de agendamento ainda não foi publicada.</p></main>` });
}

/** Parâmetros do fluxo ficam na URL: voltar no navegador preserva as escolhas. */
export interface Sel { s: string[]; p?: string; d?: string; t?: string }
const qs = (sel: Partial<Sel>) => { const u = new URLSearchParams(); (sel.s || []).forEach((x) => u.append('s', x)); if (sel.p) u.set('p', sel.p); if (sel.d) u.set('d', sel.d); if (sel.t) u.set('t', sel.t); const v = u.toString(); return v ? '?' + v : ''; };

function stepsNav(d: ShopData, sel: Sel, step: number) {
  const base = `/b/${d.shop.slug}`;
  const items: [string, string | null][] = [['Serviço', base + qs({ s: sel.s })], ['Profissional', sel.s.length ? base + qs({ s: sel.s }) + (sel.s.length ? '&pro=1' : '') : null], ['Horário', sel.p ? base + qs({ s: sel.s, p: sel.p, d: sel.d }) : null], ['Seus dados', null]];
  return h`<ol class="steps" aria-label="Etapas">${items.map(([l, href], i) => h`<li class="${i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''}" ${i + 1 === step ? raw('aria-current="step"') : ''}>${href && i + 1 < step ? h`<a href="${href}">${l}</a>` : l}</li>`)}</ol>`;
}
function summary(d: ShopData, sel: Sel, q: { durationMin: number; priceCents: number } | null) {
  if (!q) return '';
  const pro = sel.p === 'any' ? 'Quem estiver livre' : d.pros.find((p) => p.id === sel.p)?.name;
  const names = d.services.filter((x) => sel.s.includes(x.id)).map((x) => x.name).join(' + ');
  const when = sel.t && !Number.isNaN(Date.parse(sel.t)) ? (() => { const l = toLocal(new Date(sel.t!), d.shop.timezone); return `${dayLabel(l.date)}, ${hhmm(l.minutes)}`; })() : '';
  return h`<div class="tally"><div><b>${names}</b><small>${[pro, when].filter(Boolean).join(' · ')}</small></div><div class="tot"><b>${brl(q.priceCents)}</b><small>${q.durationMin} min</small></div></div>`;
}

export function bookingFlow(d: ShopData, sel: Sel & { pro?: boolean }, extra: { quote?: any; days?: { date: string; n: number; open: boolean }[]; slots?: any[]; error?: string; alternatives?: any[]; form?: { name: string; phone: string }; url?: string; mine?: any[] }) {
  const base = `/b/${d.shop.slug}`;
  let step = 1, body: Safe;
  const err = extra.error ? h`<div class="alert" role="alert">${extra.error}</div>` : '';
  if (!sel.s.length || (!sel.p && !sel.pro && !extra.quote)) {
    step = 1;
    // principais (como os cortes) viram escolha única; os demais somam
    const mains = d.services.filter((x) => x.main), extras = d.services.filter((x) => !x.main);
    const row = (x: any, type: 'radio' | 'checkbox') => h`<li><label class="item"><input type="${type}" data-price="${x.price_cents}" data-min="${x.duration_min}" data-name="${x.name}" name="s" value="${x.id}" ${sel.s.includes(x.id) ? 'checked' : ''}>
          <span class="box">${ICON.check}</span><span class="what"><span class="nm">${x.name}</span>${x.description ? h`<span class="ds">${x.description}</span>` : ''}<span class="du">${ICON.clock}${x.duration_min} min</span></span><span class="pr">${brl(x.price_cents)}</span></label></li>`;
    // reservas guardadas neste celular: aparecem no topo, sem conta nem senha
    const mine = extra.mine?.length ? h`<section class="mine" aria-labelledby="mine-h"><h2 id="mine-h">Seus horários</h2>
      <ul>${extra.mine.map((b: any) => { const L = toLocal(new Date(b.starts_at), d.shop.timezone); return h`<li><a href="${base}/reserva/${b.token}">
        <span class="mw"><b>${dayLabel(L.date)}</b><span>${hhmm(L.minutes)}</span></span>
        <span class="ms">${b.items.map((i: any) => i.name).join(' + ')} · ${b.pro_name}</span>
        <span class="mgo">Ver, remarcar ou cancelar ${ICON.right}</span></a></li>`; })}</ul></section>` : '';
    body = h`${mine}<h2>Escolha o serviço</h2>${err}<p class="hint">${mains.length ? 'Escolha um principal e, se quiser, some outros. Tempo e valor somam.' : 'Pode marcar mais de um. Tempo e valor somam.'}</p>
      <form method="get" action="${base}" class="menu-form">
        ${mains.length ? h`<fieldset class="mgroup"><legend>Principal <small>escolha um</small></legend><ul class="menu">${mains.map((x) => row(x, 'radio'))}</ul></fieldset>
        ${extras.length ? h`<fieldset class="mgroup"><legend>Adicionais <small>pode somar</small></legend><ul class="menu">${extras.map((x) => row(x, 'checkbox'))}</ul></fieldset>` : ''}` : h`<ul class="menu">${d.services.map((x) => row(x, 'checkbox'))}</ul>`}
        <input type="hidden" name="pro" value="1">
        <div class="bar"><span class="hint">Escolha ao menos um serviço</span><button class="btn primary">Continuar</button></div>
      </form>`;
  } else if (!sel.p) {
    step = 2;
    body = h`<h2>Com quem?</h2>
      <ul class="pros">
        <li><a class="pro" href="${base + qs({ s: sel.s, p: 'any' })}"><span class="av any">${ICON.team}</span><span><b>Quem estiver livre</b><small>Mostra mais horários</small></span>${ICON.right}</a></li>
        ${d.pros.map((p) => h`<li><a class="pro" href="${base + qs({ s: sel.s, p: p.id })}">${p.photo_v ? h`<span class="av photo"><img src="/b/${d.shop.slug}/foto/${p.id}?v=${p.photo_v}" alt="" width="88" height="88" loading="lazy"></span>` : h`<span class="av">${initials(p.name)}</span>`}<span><b>${p.name}</b>${p.title ? h`<small>${p.title}</small>` : ''}</span>${ICON.right}</a></li>`)}
      </ul>`;
  } else if (!sel.t || extra.slots) {
    step = 3;
    const slots = extra.slots || [];
    const groups = [['Manhã', 0, 720], ['Tarde', 720, 1080], ['Noite', 1080, 1440]].map(([l, a, b]) => [l, slots.filter((x) => x.min >= (a as number) && x.min < (b as number))] as const).filter((g) => g[1].length);
    body = h`<h2 id="horario">Escolha o horário</h2>${err}
      <nav class="days" aria-label="Dias">${(extra.days || []).map((x) => { const dt = new Date(x.date + 'T12:00:00Z'); const i = Math.round((Date.parse(x.date) - Date.parse(toLocal(clock.now(), d.shop.timezone).date)) / 864e5); const lab = i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : DOW[dt.getUTCDay()];
        return x.n ? h`<a class="day ${sel.d === x.date ? 'on' : ''}" href="${base + qs({ s: sel.s, p: sel.p, d: x.date })}#horario" ${sel.d === x.date ? raw('aria-current="date"') : ''}><small>${lab}</small><b>${dt.getUTCDate()}</b><em>${x.n} ${x.n === 1 ? 'vaga' : 'vagas'}</em></a>`
          : h`<span class="day off"><small>${lab}</small><b>${dt.getUTCDate()}</b><em>${x.open ? 'lotado' : 'fechado'}</em></span>`; })}</nav>
      ${groups.length ? h`<form method="get" action="${base}" class="menu-form slot-form">${sel.s.map((x) => h`<input type="hidden" name="s" value="${x}">`)}<input type="hidden" name="p" value="${sel.p}"><input type="hidden" name="d" value="${sel.d}">
        ${groups.map(([l, ts]) => h`<fieldset class="period"><legend>${l}</legend><div class="slots">${ts.map((x) => h`<label class="slot"><input type="radio" name="t" value="${x.startsAt}" required><span>${x.time}</span></label>`)}</div></fieldset>`)}
        <div class="bar"><span class="hint">Escolha um horário</span><button class="btn primary">Continuar</button></div></form>` : ((extra.days || []).some((x: any) => x.n) ? h`<p class="empty">Sem horário livre neste dia. Escolha outro dia acima.</p>` : h`<p class="empty">Nenhum horário livre ${sel.p === 'any' ? '' : 'com este profissional '}nos próximos dias.${sel.p === 'any' ? '' : h` <a class="lnk" href="${base + qs({ s: sel.s, p: 'any' })}#horario">Ver com quem estiver livre</a>.`}</p>${d.shop.phone ? h`<p><a class="btn" href="${waLink(d.shop.phone)}?text=${encodeURIComponent('Olá! Não achei horário livre no link. Tem algum encaixe?')}" target="_blank" rel="noopener">${BRAND.whatsapp} Pedir encaixe no WhatsApp</a></p>` : ''}`)}`;
  } else {
    step = 4;
    body = h`<h2>Seus dados</h2>${err}
      <form method="post" action="${base}/reservar" class="details" autocomplete="on">
        ${sel.s.map((x) => h`<input type="hidden" name="s" value="${x}">`)}<input type="hidden" name="p" value="${sel.p}"><input type="hidden" name="t" value="${sel.t}"><input type="hidden" name="k" value="${newToken(18)}">
        <div class="field"><label for="nm">Nome</label><input class="input" id="nm" name="name" autocomplete="name" required minlength="2" maxlength="80" value="${extra.form?.name ?? ''}"></div>
        <div class="field"><label for="ph">WhatsApp</label><input class="input" id="ph" name="phone" type="tel" autocomplete="tel" inputmode="tel" required placeholder="(11) 98765-4321" value="${extra.form?.phone ?? ''}"></div>
        <div class="hp" aria-hidden="true"><label for="ws">Não preencha</label><input id="ws" name="website" tabindex="-1" autocomplete="off"></div>
        <p class="hint">Pagamento ${words(d.shop.niche).na}. Você recebe um link para ver, remarcar ou cancelar o horário${d.shop.policy.cancel_until_min ? ` até ${d.shop.policy.cancel_until_min >= 1440 ? '1 dia' : d.shop.policy.cancel_until_min / 60 + 'h'} antes` : ''}.</p>
        <p class="hint privacy">Seu nome e WhatsApp ficam só com a ${d.shop.name}, para o agendamento e o lembrete. Nada de propaganda de outras empresas.</p>
        <div class="bar"><a class="btn ghost" href="${base + qs({ s: sel.s, p: sel.p, d: sel.d })}">Trocar horário</a><button class="btn primary">Confirmar horário</button></div>
      </form>`;
  }
  return frame(d, `Agendar · ${d.shop.name}`, h`<section class="book">${stepsNav(d, sel, step)}${summary(d, sel, extra.quote ?? null)}<div class="pane">${body}</div></section>`, { url: extra.url });
}

type Move = { blocked: boolean; days: { date: string; open: boolean; n: number }[]; d: string; slots: any[] };
function moveSection(d: ShopData, link: string, m: Move) {
  if (m.blocked) return h`<div class="alert">A remarcação online está indisponível agora. Fale com ${words(d.shop.niche).a}.</div>`;
  const t0 = toLocal(clock.now(), d.shop.timezone).date;
  const groups = [['Manhã', 0, 720], ['Tarde', 720, 1080], ['Noite', 1080, 1440]].map(([l, a, b]) => [l, m.slots.filter((x) => x.min >= (a as number) && x.min < (b as number))] as const).filter((g) => g[1].length);
  return h`<section class="move" id="remarcar"><h3>Escolha o novo horário</h3>
    <nav class="days" aria-label="Dias">${m.days.map((x) => { const dt = new Date(x.date + 'T12:00:00Z'); const i = Math.round((Date.parse(x.date) - Date.parse(t0)) / 864e5); const lab = i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : DOW[dt.getUTCDay()];
      return x.n ? h`<a class="day ${m.d === x.date ? 'on' : ''}" href="${link}?remarcar=1&d=${x.date}#remarcar" ${m.d === x.date ? raw('aria-current="date"') : ''}><small>${lab}</small><b>${dt.getUTCDate()}</b><em>${x.n} ${x.n === 1 ? 'vaga' : 'vagas'}</em></a>`
        : h`<span class="day off"><small>${lab}</small><b>${dt.getUTCDate()}</b><em>${x.open ? 'lotado' : 'fechado'}</em></span>`; })}</nav>
    ${groups.length ? h`<form method="post" action="${link}/remarcar">${groups.map(([l, ts]) => h`<div class="period"><h3>${l}</h3><div class="slots">${ts.map((x) => h`<button class="slot" name="t" value="${x.startsAt}">${x.time}</button>`)}</div></div>`)}</form>`
      : h`<p class="empty">Sem horário livre neste dia com o mesmo profissional. Escolha outro dia acima.</p>`}
    <p><a href="${link}">Manter o horário atual</a></p>
  </section>`;
}

export function managePage(d: ShopData, b: any, token: string, o: { url?: string; fresh?: boolean; error?: string; cancelled?: boolean; confirmed?: boolean; moved?: boolean; move?: Move }) {
  const s = d.shop, L = toLocal(new Date(b.starts_at), s.timezone);
  const ymd = L.date.replace(/-/g, ''), st = `${ymd}T${hhmm(L.minutes).replace(':', '')}00`, en = `${ymd}T${hhmm(L.minutes + b.duration_min).replace(':', '')}00`;
  const services = b.items.map((i: any) => i.name).join(' + ');
  const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(services + ' · ' + s.name)}&dates=${st}/${en}&ctz=${encodeURIComponent(s.timezone)}&location=${encodeURIComponent(s.address)}`;
  const link = `/b/${s.slug}/reserva/${token}`;
  return frame(d, `Sua reserva · ${s.name}`, h`<section class="book ticket">
    ${o.fresh && b.status === 'confirmed' ? h`<p class="ok">${ICON.check} Horário reservado</p><h2>Até ${L.date === toLocal(clock.now(), s.timezone).date ? 'hoje' : dayLabel(L.date).toLowerCase()}, ${b.customer_name.split(' ')[0]}.</h2>` : h`<h2>Sua reserva</h2>`}
    ${o.error ? h`<div class="alert" role="alert">${o.error}</div>` : ''}
    ${o.moved ? h`<p class="ok" role="status">${ICON.check} Horário remarcado</p>` : ''}
    ${b.status === 'cancelled' ? h`<div class="alert">${o.cancelled ? 'Reserva cancelada. O horário foi liberado.' : 'Esta reserva foi cancelada.'}</div>` : ''}
    ${b.client_confirmed_at && b.status !== 'cancelled' ? h`<p class="ok presence" role="status">${ICON.check} Presença confirmada${o.confirmed ? '. Até lá!' : ''}</p>` : ''}
    ${b.canConfirm && !o.fresh && !o.move ? h`<form method="post" action="${link}/confirmar" class="confirm"><button class="btn primary wide">${ICON.check} Confirmar presença</button><p class="hint">Assim ${words(s.niche).a} sabe que pode contar com você.</p></form>` : ''}
    <dl class="comanda">
      <dt>Quando</dt><dd>${dayLabel(L.date)}, ${hhmm(L.minutes)}</dd>
      <dt>Serviço</dt><dd>${services}</dd>
      <dt>Com</dt><dd>${b.pro_name}</dd>
      <dt>Duração</dt><dd>${b.duration_min} min</dd>
      <dt class="tot">Total</dt><dd class="tot">${brl(b.price_cents)}</dd>
    </dl>
    ${o.fresh && b.status !== 'cancelled' && o.url && b.customer_phone ? (() => {
      // manda para o próprio WhatsApp do cliente: o horário e o link ficam guardados na conversa dele
      const me = String(b.customer_phone).replace(/\D/g, ''), to = me.length <= 11 ? '55' + me : me;
      const msg = `Meu horário na ${s.name}: ${dayLabel(L.date)}, ${hhmm(L.minutes)} (${services} com ${b.pro_name}).
Para ver, remarcar ou cancelar: ${o.url}
Para marcar de novo: ${o.url.split('/reserva/')[0]}`;
      return h`<div class="keep-wa"><a class="btn primary wide" href="https://wa.me/${to}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${ICON.check} Guardar no meu WhatsApp</a>
        <p class="hint">Toque aqui e envie a mensagem para você mesmo. Assim o horário fica salvo no seu WhatsApp e, se precisar remarcar ou cancelar, é só tocar no link da mensagem.</p></div>`; })() : ''}
    ${o.move ? moveSection(d, link, o.move) : b.status !== 'cancelled' ? h`<div class="actions">
      <a class="btn" href="${gcal}" target="_blank" rel="noopener">${ICON.agenda} Salvar na agenda</a>
      ${b.canChange ? h`<a class="btn" href="${link}?remarcar=1#remarcar">${ICON.clock} Remarcar</a>` : ''}
      ${s.phone ? h`<a class="btn" href="https://wa.me/${s.phone.length <= 11 ? '55' + s.phone : s.phone}?text=${encodeURIComponent(`Olá! Tenho horário ${dayLabel(L.date)} às ${hhmm(L.minutes)} (${services}).`)}" target="_blank" rel="noopener">Falar com ${words(s.niche).a}</a>` : ''}
    </div>` : ''}
    ${o.move ? '' : b.canCancel ? h`<form method="post" action="${link}/cancelar" class="cancel"><button class="btn ghost danger">Cancelar reserva</button></form>` : b.status !== 'cancelled' && b.status !== 'completed' ? h`<p class="hint">Para cancelar ou remarcar agora, fale com ${words(s.niche).a}.</p>` : ''}
    <p><a href="/b/${s.slug}">Fazer outro agendamento</a></p>
  </section>`, { noindex: true });
}

export function daysStrip(today: string, n: number) { return Array.from({ length: n }, (_, i) => addDays(today, i)); }
