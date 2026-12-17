import { h, doc, LOGO, Safe, flash, ICON, ASSET_V, MODO_BTN } from './html.ts';
import { readFileSync } from 'node:fs';
import { PLATFORM, brl, normalizeSlug } from '../lib/core.ts';
import { NICHES, NICHE, words, isNiche, type Niche } from '../domain/niches.ts';

/* Site de vendas. Identidade em DESIGN.md: branco, preto quente, vermelho de cadeira de barbeiro;
   Bricolage Grotesque nos títulos e Geist no texto (as mesmas do painel). As imagens são recortes das telas reais
   (scripts/recortes.ts), em tamanho legível, cada uma explicando uma parte da rotina. */
function shell(title: string, main: Safe, o: { desc?: string; user?: boolean; home?: boolean } = {}) {
  return doc({ title, desc: o.desc, css: ['site.css'], scripts: ['forms.js'], bodyClass: 'site', body: h`
  <header class="top"><div class="wrap">
    <a class="brand" href="/" aria-label="${PLATFORM.name}, início">${LOGO}<span>${PLATFORM.name}</span></a>
    <nav aria-label="Principal">
      <a class="hide-sm" href="${o.home ? '' : '/'}#rotina">Como funciona</a><a href="/planos">Preços</a><a class="hide-md" href="/exemplo">Barbearia de exemplo</a>
      ${MODO_BTN}${o.user ? h`<a class="btn red sm" href="/app">Meu painel</a>` : h`<a href="/entrar">Entrar</a><a class="btn red sm" href="/criar-conta">Testar grátis</a>`}
    </nav>
  </div></header>
  <div id="conteudo">${main}</div>
  <footer class="foot"><div class="wrap">
    <div class="foot-brand"><a class="brand" href="/">${LOGO}<span>${PLATFORM.name}</span></a><p>Agenda, lembretes, caixa e comissão para barbearias. Feito no Brasil.</p></div>
    <nav aria-label="Rodapé"><a href="/planos">Preços</a><a href="/exemplo">Barbearia de exemplo</a><a href="/contato">Contato e suporte</a><a href="/termos">Termos de uso</a><a href="/privacidade">Privacidade</a><a href="/entrar">Entrar</a></nav>
  </div></footer>` });
}

/* Quem vê o quê: tirado das permissões reais (PERMS em accounts.ts). */
const ROLES_TABLE: [string, string, string, string, string][] = [
  ['Agenda', 'De todos', 'De todos', 'De todos', 'Só a dele'],
  ['Fechar comanda', 'Sim', 'Sim', 'Sim', 'Dos clientes dele'],
  ['Caixa do dia e fechamento', 'Sim', 'Sim', 'Sim', 'Não'],
  ['Clientes e histórico', 'Sim', 'Sim', 'Sim', 'Não'],
  ['Financeiro e comissões', 'De todos', 'De todos', 'Não', 'Só a dele'],
  ['Serviços, preços, horários e equipe', 'Sim', 'Sim', 'Não', 'Não'],
  ['Assinatura e acessos ao painel', 'Sim', 'Não', 'Não', 'Não'],
];

/** Recorte de tela real; no celular pode trocar por outro recorte (mesma tela, versão de celular). */
const imageUrl = (file: string) => `/static/img/${file}?v=${ASSET_V}`;
const webpUrl = (file: string) => imageUrl(file.replace(/\.jpg$/, '.webp'));
const shot = (o: { src: string; w: number; h: number; alt: string; mob?: { src: string; w: number; h: number }; eager?: boolean; cls?: string }) => h`<picture class="${o.cls ?? ''}">
  ${o.mob ? h`<source media="(max-width: 700px)" type="image/webp" srcset="${webpUrl(o.mob.src)}" width="${o.mob.w}" height="${o.mob.h}">
  <source media="(max-width: 700px)" srcset="${imageUrl(o.mob.src)}" width="${o.mob.w}" height="${o.mob.h}">` : ''}
  <source type="image/webp" srcset="${webpUrl(o.src)}" width="${o.w}" height="${o.h}">
  <img src="${imageUrl(o.src)}" alt="${o.alt}" width="${o.w}" height="${o.h}" ${o.eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></picture>`;

const launchNotice = h`<p class="launch-note">Teste grátis primeiro. Para assinar, é só chamar no WhatsApp e pagar por Pix.</p>`;
export function home(o: { trialDays: number; user: boolean; plans: any[]; billingOpen?: boolean }) {
  const fromPrice = Math.min(...o.plans.map((p: any) => p.price_cents).filter((v: number) => v > 0), Infinity); const perPro = o.plans.some((p: any) => p.per_professional); const hasFrom = Number.isFinite(fromPrice);
  const priced = o.plans.some((p) => p.price_cents > 0);
  return shell(`${PLATFORM.name} · agenda, lembretes, caixa e comissão para barbearias`, h`
  <main>
    <section class="hero"><div class="wrap hero-grid">
      <div class="hero-copy">
        <p class="kicker">Sistema para barbearia</p>
        <h1>Chega de parar o corte para responder mensagem.</h1>
        <p class="lede">Seu cliente escolhe o barbeiro e o horário pelo link, sem baixar nada, e remarca sozinho. Na véspera, um toque abre o WhatsApp da barbearia com o lembrete pronto. A partir do plano Intermediário, você também fecha o caixa e já sabe a comissão de cada barbeiro.</p>
        ${o.billingOpen === false ? launchNotice : ''}
        <div class="cta"><a class="btn red lg" href="/criar-conta">Criar minha barbearia</a><a class="btn line lg" href="/exemplo">Ver uma barbearia de exemplo</a></div>
        <ul class="promises">${hasFrom ? h`<li><a href="#precos">A partir de ${brl(fromPrice)}${perPro ? ' por barbeiro' : ''}/mês</a></li>` : ''}<li>${o.trialDays} dias grátis</li><li>Sem cartão para testar</li><li>Sem taxa por agendamento</li></ul>
      </div>
      <div class="hero-demo" aria-label="Exemplo: o cliente escolhe o horário e recebe o lembrete">
        <figure class="phone">${shot({ src: 'demo-cliente-horario.jpg', w: 780, h: 1688, alt: 'Página de agendamento no celular do cliente, com os horários livres de amanhã', eager: true })}</figure>
        <div class="bubble" aria-hidden="true">
          <small>Mensagem pronta no WhatsApp da barbearia</small>
          <p>Olá, Caio! Passando para lembrar do seu horário amanhã às 15:00 na Navalha &amp; Co. com Diego.</p>
          <p>Confirme, remarque ou cancele por aqui: <u>link da reserva</u></p>
        </div>
      </div>
    </div></section>

    <section class="counter" id="rotina"><div class="wrap counter-grid">
      <div class="counter-copy">
        <p class="kicker on-dark">No balcão</p>
        <h2>O dia inteiro da barbearia numa tela só.</h2>
        <ol class="points">
          <li><b>Quem é o próximo</b> e quanto falta. Quando der a hora, um toque marca como atendido e já abre a comanda.</li>
          <li><b>A linha do dia de cada barbeiro</b>, com pausas, folgas e o “agora” marcado. Dá para ver o buraco na agenda antes de ele acontecer.</li>
          <li><b>O próximo horário livre</b> de cada um, para encaixar quem chega sem marcar.</li>
        </ol>
      </div>
      <figure class="screen">${shot({ src: 'demo-hoje.jpg', w: 2096, h: 1252, alt: 'Tela Hoje do painel: próximo cliente às 15:00, resumo do dia e a linha do dia de cada barbeiro', mob: { src: 'demo-hoje-celular.jpg', w: 780, h: 1688 } })}</figure>
    </div></section>

    <section class="prices" id="precos"><div class="wrap">
      <h2>Você paga por barbeiro. Sem taxa por agendamento.</h2>
      <p class="body">Escolha pelo que a barbearia precisa: só a agenda e os lembretes, ou também o caixa, a comissão e o financeiro do mês. Todos os planos começam com ${o.trialDays} dias grátis, sem cartão.</p>
      ${priceExample(o.plans)}
      ${!priced ? h`<p class="price-note"><b>Os preços ainda estão sendo definidos.</b><span>Enquanto isso, você testa por ${o.trialDays} dias sem cartão. Nada é cobrado sem você escolher um plano, e o preço aparece aqui antes.</span></p>` : h`<div class="price-grid home-prices">${priceCards(o.plans)}</div>`}
    </div></section>

    <section class="loop"><div class="wrap">
      <p class="kicker">Menos falta</p>
      <h2>O lembrete sai do seu WhatsApp e volta respondido.</h2>
      <div class="loop-grid">
        <ol class="steps">
          <li><b>Na véspera</b>, a tela Lembretes lista os horários de amanhã. Um toque abre o WhatsApp da barbearia com a mensagem e o link do cliente.</li>
          <li><b>O cliente abre o link</b> e confirma presença, remarca para um horário livre ou cancela.</li>
          <li><b>No painel</b> aparece quem confirmou. Se ele cancelou, o horário já voltou para a agenda.</li>
        </ol>
        <figure class="screen">${shot({ src: 'demo-lembretes.jpg', w: 1416, h: 768, alt: 'Lista de lembretes de amanhã: horário, cliente, serviço, barbeiro e o botão WhatsApp de cada um', mob: { src: 'demo-lembretes-celular.jpg', w: 780, h: 1688 } })}</figure>
        <figure class="phone sm">${shot({ src: 'demo-cliente-link.jpg', w: 780, h: 1688, alt: 'Tela do cliente com os botões confirmar presença, remarcar e cancelar' })}</figure>
      </div>
      <p class="note">O envio é por um toque, do número da própria barbearia. Não há mensagem automática nem custo por mensagem.</p>
    </div></section>

    <section class="money"><div class="wrap money-grid">
      <div>
        <p class="kicker">Caixa</p>
        <h2>Atendeu, fechou a comanda.</h2>
        <p class="body">Serviço extra, pomada, desconto e pagamento em Pix, dinheiro com troco, débito, crédito ou dividido em dois. No fim do dia, o caixa mostra quanto entrou em cada forma e quanto devia ter na gaveta.</p>
        <figure class="screen pay">${shot({ src: 'demo-comanda.jpg', w: 682, h: 864, alt: 'Comanda de um corte de 45 reais com as formas de pagamento Pix, dinheiro, débito, crédito ou outro' })}</figure>
      </div>
      <div>
        <p class="kicker">Comissão</p>
        <h2>Comissão que o barbeiro entende.</h2>
        <p class="body">Você define a porcentagem de cada um. A cada comanda, o sistema separa o que é dele e o que fica na barbearia, já com o desconto tirado. Produto vendido não entra. Ele vê a dele no celular; você vê a de todos.</p>
        <figure class="screen comm-desk">${shot({ src: 'demo-comissao.jpg', w: 1148, h: 750, alt: 'Comissões do mês por barbeiro: quanto atendeu, quanto é dele e quanto fica na barbearia, com explicação do cálculo' })}</figure>
        <div class="comm-mob" role="img" aria-label="Exemplo: corte de 45 reais com o Rafael, que tem 50 por cento: 22 reais e 50 para ele e 22 reais e 50 para a barbearia"><p class="cm-head">Exemplo de uma comanda</p><div class="cm-row"><span>Corte · Rafael <small>50%</small></span><b>R$ 45,00</b></div><div class="cm-split"><div><small>Para o Rafael</small><b>R$ 22,50</b></div><div><small>Para a barbearia</small><b>R$ 22,50</b></div></div><p class="cm-note">No fim do mês, o financeiro soma tudo por barbeiro.</p></div>
      </div>
    </div></section>

    <section class="plain"><div class="wrap">
      <h2>Sem letra miúda.</h2>
      <div class="plain-grid">
        <div><h3>Sem taxa por agendamento</h3><p>Mensalidade fixa. Marcou cem horários no mês? Paga o mesmo.</p></div>
        <div><h3>Sem fidelidade</h3><p>Sem multa e sem contrato. Se não renovar, o acesso vai até o fim do período pago e seus dados ficam guardados se quiser voltar.</p></div>
        <div><h3>Os clientes são seus</h3><p>Nome, WhatsApp e histórico ficam com a sua barbearia. Exporte ou apague os dados de um cliente quando ele pedir.</p></div>
        <div><h3>O cliente não baixa nada</h3><p>Ele marca pelo link no navegador do celular. Você usa o painel no computador do balcão ou no celular.</p></div>
      </div>
    </div></section>

    <section class="roles"><div class="wrap roles-grid">
      <div>
        <h2>Cada um entra com o próprio acesso.</h2>
        <p class="body">O barbeiro vê a agenda e a comissão dele. A recepção cuida da agenda e do caixa. O dono vê tudo. Quem não tem permissão não abre a tela, nem digitando o endereço. O caixa e as comissões entram a partir do plano Intermediário, e o financeiro do mês, no Completo.</p>
      </div>
      <div class="table-scroll" tabindex="0" role="region" aria-label="O que cada função vê"><table class="rtable">
        <thead><tr><th scope="col"><span class="sr">Recurso</span></th><th scope="col">Dono</th><th scope="col">Gerente</th><th scope="col">Recepção</th><th scope="col">Barbeiro</th></tr></thead>
        <tbody>${ROLES_TABLE.map(([what, ...cells]) => h`<tr><th scope="row">${what}</th>${cells.map((c) => h`<td class="${c === 'Não' ? 'no' : ''}">${c}</td>`)}</tr>`)}</tbody>
      </table></div>
    </div></section>


    <section class="faq-home"><div class="wrap">
      <h2>Perguntas de quem está pensando em testar</h2>
      <div class="faq-list">
        <details><summary>Preciso de cartão para testar?</summary><p>Não. São ${o.trialDays} dias usando com a sua agenda de verdade. Se não servir, é só não assinar.</p></details>
        <details><summary>O cliente precisa baixar aplicativo?</summary><p>Não. Ele marca pelo link da barbearia, no navegador do celular. Coloque o link na bio do Instagram e mande no WhatsApp.</p></details>
        <details><summary>O lembrete sai sozinho?</summary><p>É um toque por cliente: o sistema monta a mensagem com o horário e o link e abre o WhatsApp da barbearia, você só envia. Não tem custo por mensagem.</p></details>
        <details><summary>Funciona com mais de um barbeiro?</summary><p>Sim. Cada um tem a própria coluna na agenda, a própria escala e, se você quiser, o próprio acesso, vendo só a agenda e a comissão dele.</p></details>
        <details><summary>Tem fidelidade ou multa?</summary><p>Não. Se cancelar, o acesso continua até o fim do mês pago e seus dados ficam guardados se quiser voltar.</p></details>
        <details><summary>Os dados dos meus clientes são de quem?</summary><p>Da sua barbearia. Quando um cliente pedir, você exporta ou apaga os dados dele pelo painel, como prevê a LGPD.</p></details>
      </div>
    </div></section>

    <section class="niches"><div class="wrap">
      <h2>Não é barbearia?</h2>
      <p class="body">O ${PLATFORM.name} também atende salões de beleza, manicures e nail designers, clínicas de estética, estúdios de tatuagem e banho e tosa. A agenda, os lembretes e o caixa são os mesmos; mudam as palavras e os serviços sugeridos.</p>
      <ul class="niche-links">${NICHES.filter((n) => n !== 'barbearia').map((n) => h`<li><a href="/${n}">${NICHE[n].label}${ICON.right}</a></li>`)}</ul>
    </div></section>

    <section class="closing"><div class="wrap closing-grid">
      <h2>Monte hoje a agenda de amanhã.</h2>
      <div><p>Crie a conta, confira os serviços e horários que já vêm sugeridos e publique a página quando estiver do seu jeito.</p>
      <a class="btn white lg" href="/criar-conta">Criar minha barbearia</a></div>
    </div></section>
  </main>`, { desc: 'Agenda online, lembretes por WhatsApp, caixa e comissão para barbearias. Sem taxa por agendamento. Teste grátis.', user: o.user, home: true });
}

const FEATURE: Record<string, string> = { relatorios: 'Financeiro do mês: faturamento, ticket médio e relatórios', suporte_prioritario: 'Suporte prioritário no WhatsApp', agenda: 'Agenda por profissional', pagina_publica: 'Página de agendamento com sua marca', servicos: 'Serviços e preços', equipe: 'Equipe com acessos separados', caixa: 'Caixa, comandas e fechamento do dia', clientes: 'Clientes e histórico', comissoes: 'Comissões calculadas', fidelidade: 'Fidelidade', lembretes: 'Lembretes por WhatsApp, com confirmação e remarcação pelo cliente', relatorios_avancados: 'Relatórios avançados', multiusuario_avancado: 'Permissões avançadas' };
const SOON = new Set(['fidelidade', 'relatorios_avancados', 'multiusuario_avancado']);

/* ---------- contato, termos e privacidade ---------- */
export function contactPage(o: { sent?: boolean; error?: string; v?: Record<string, string>; user: boolean }) {
  const v = o.v ?? {};
  return shell(`Contato · ${PLATFORM.name}`, h`<main class="auth"><div class="contact-grid">
    <section class="contact-copy"><h1>Fale com a gente</h1><p>Dúvidas sobre o sistema, planos ou ajuda para configurar a sua barbearia. Respondemos por e-mail em dias úteis.</p>
      <dl>${PLATFORM.supportEmail ? h`<dt>E-mail</dt><dd class="sel">${PLATFORM.supportEmail}</dd>` : ''}${PLATFORM.supportPhone ? h`<dt>WhatsApp</dt><dd class="sel">${PLATFORM.supportPhone}</dd>` : ''}</dl></section>
    ${o.sent ? h`<div class="auth-card"><h2>Mensagem recebida</h2><p>Obrigado. Vamos responder no e-mail que você informou.</p><a class="btn" href="/">Voltar ao início</a></div>`
      : h`<form method="post" action="/contato" class="auth-card">${flash(undefined, o.error)}
      <div class="field"><label for="cn">Seu nome</label><input class="input" id="cn" name="name" required maxlength="80" value="${v.name ?? ''}"></div>
      <div class="field"><label for="ce">E-mail</label><input class="input" id="ce" name="email" type="email" required maxlength="120" value="${v.email ?? ''}"></div>
      <div class="field"><label for="cw">WhatsApp (opcional)</label><input class="input" id="cw" name="phone" inputmode="tel" value="${v.phone ?? ''}"></div>
      <div class="field"><label for="cb">Barbearia (opcional)</label><input class="input" id="cb" name="shop" maxlength="80" value="${v.shop ?? ''}"></div>
      <div class="field"><label for="cm">Mensagem</label><textarea class="input" id="cm" name="message" rows="5" required maxlength="2000">${v.message ?? ''}</textarea></div>
      <div class="hp" aria-hidden="true"><label for="cs">Não preencha</label><input id="cs" name="site" tabindex="-1" autocomplete="off"></div>
      <button class="btn primary wide">Enviar mensagem</button>
      <p class="hint">Usamos estes dados só para responder você. Veja a <a href="/privacidade">política de privacidade</a>.</p></form>`}
  </div></main>`, { user: o.user, desc: 'Contato e suporte.' });
}

const legalDraft = () => process.env.LEGAL_REVIEWED === '1' ? '' : h`<div class="legal-draft">Versão preliminar para o período de testes.</div>`;
/** Quem oferece o serviço: pode ser pessoa física (nome + CPF) antes de abrir empresa, ou empresa (razão social + CNPJ).
 *  COMPANY_DOC aceita CPF (11 dígitos) ou CNPJ (14); o rótulo certo sai do tamanho. Sem ele, o documento não aparece. */
const CO = () => {
  const d = (process.env.COMPANY_DOC || '').replace(/\D/g, '');
  const doc = d.length === 14 ? `CNPJ ${d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}` : d.length === 11 ? `CPF ${d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')}` : '';
  return { name: process.env.COMPANY_NAME || 'Cadeira (em fase de lançamento)', doc, who: `${process.env.COMPANY_NAME || 'Cadeira (em fase de lançamento)'}${doc ? `, ${doc}` : ''}`, city: process.env.COMPANY_CITY || '' };
};
export function termsPage(user: boolean) {
  const c = CO();
  return shell(`Termos de uso · ${PLATFORM.name}`, h`<main class="wrap legal">${legalDraft()}<h1>Termos de uso</h1><p class="muted">Última atualização: ${new Date().getFullYear()}</p>
    <h2>1. Quem somos e o que oferecemos</h2><p>O ${PLATFORM.name} é um software de agenda, página de agendamento, caixa e gestão para barbearias, oferecido por ${c.who} (“nós”). Estes termos valem para a pessoa ou empresa que cria uma conta para usar o sistema na sua barbearia (“você”).</p>
    <h2>2. Conta e acesso</h2><p>Você é responsável pelas informações do cadastro, pela guarda da sua senha e pelos acessos que der à sua equipe. Avise-nos se suspeitar de uso indevido da sua conta.</p>
    <h2>3. Teste, planos e pagamento</h2><p>Os planos, preços, limites e o período de teste são os mostrados na página de planos no momento da contratação. Enquanto a contratação online não estiver disponível, a mensalidade é paga por Pix, combinado pelo WhatsApp do suporte, e o acesso é liberado manualmente depois que o recebimento é confirmado. Não pedimos nem guardamos dados de cartão. Mudar para um plano maior vale na hora; para um menor, na renovação. Sem fidelidade e sem multa.</p>
    <h2>4. Atraso e cancelamento</h2><p>Se a mensalidade não for paga, há um período de tolerância informado no painel. Depois dele, o agendamento online e o painel ficam suspensos até o pagamento; os dados não são apagados. Você pode cancelar quando quiser, avisando pelo suporte ou simplesmente não renovando; o acesso continua até o fim do período pago e não há reembolso proporcional de período já liberado.</p>
    <h2>5. Dados dos seus clientes</h2><p>Os dados que a sua barbearia registra sobre os clientes dela (nome, WhatsApp, horários, pagamentos) pertencem à sua barbearia, que decide como usá-los (controladora, nos termos da LGPD). Nós tratamos esses dados apenas para prestar o serviço (operadora), conforme a política de privacidade. O sistema oferece exportação e exclusão dos dados de um cliente quando ele pedir.</p>
    <h2>6. Uso adequado</h2><p>Não é permitido usar o sistema para enviar mensagens não solicitadas em massa, cadastrar dados sem base legal, tentar acessar dados de outras barbearias ou prejudicar o funcionamento do serviço.</p>
    <h2>7. Disponibilidade</h2><p>Trabalhamos para manter o sistema no ar e com cópias de segurança diárias, mas podem ocorrer interrupções para manutenção ou por falhas de terceiros. Avisaremos com antecedência sempre que possível.</p>
    <h2>8. Responsabilidade</h2><p>O sistema organiza a agenda e o caixa, mas a prestação do serviço ao cliente final, preços e cobranças da barbearia são responsabilidade da barbearia.</p>
    <h2>9. Alterações</h2><p>Podemos atualizar estes termos. Mudanças relevantes serão avisadas no painel com antecedência.</p>
    <h2>10. Foro</h2><p>${c.city ? 'Fica eleito o foro de ' + c.city + ', salvo regra legal em contrário.' : 'Aplica-se o foro competente conforme a legislação.'}</p>
    <p>Dúvidas: <a href="/contato">Fale com o suporte</a></p></main>`, { user, desc: 'Termos de uso.' });
}
export function privacyPage(user: boolean) {
  const c = CO();
  return shell(`Privacidade · ${PLATFORM.name}`, h`<main class="wrap legal">${legalDraft()}<h1>Política de privacidade</h1><p class="muted">Última atualização: ${new Date().getFullYear()}</p>
    <h2>1. Quem trata os dados</h2><p>${c.who}, responsável pelo ${PLATFORM.name}. Contato do encarregado de dados: ${process.env.DPO_EMAIL || PLATFORM.supportEmail || h`<a href="/contato">Formulário de contato</a>`}.</p>
    <h2>2. Dados dos donos e da equipe das barbearias</h2><p>Coletamos nome, e-mail, senha (guardada de forma irreversível, nunca em texto), dados da barbearia e registros de uso necessários para segurança (como data e ação). Usamos para prestar o serviço, cobrar a assinatura, dar suporte e cumprir obrigações legais. Aqui somos controladores.</p>
    <h2>3. Dados dos clientes das barbearias</h2><p>Quando alguém agenda numa barbearia, registramos nome, WhatsApp, horários e pagamentos em nome daquela barbearia. Ela é a controladora e nós somos operadores: usamos esses dados apenas para o funcionamento do sistema dela. Cada barbearia só acessa os próprios dados.</p>
    <h2>4. Pagamentos</h2><p>Hoje a mensalidade é paga por Pix, combinado pelo WhatsApp. Registramos o plano, o valor, o período e a data do pagamento. Não pedimos nem armazenamos dados de cartão. Se passarmos a usar um intermediador de pagamentos, ele será informado aqui antes.</p>
    <h2>5. Cookies</h2><p>Usamos apenas cookies essenciais: o que mantém você conectado e um aviso temporário de confirmação de ações. Não usamos cookies de publicidade.</p>
    <h2>6. Compartilhamento</h2><p>Compartilhamos dados apenas com quem é necessário para o serviço funcionar (hospedagem do site, banco de dados e, quando houver, envio de e-mail) ou quando a lei exigir. Não vendemos dados.</p>
    <h2>7. Por quanto tempo guardamos</h2><p>Dados da conta e da barbearia: enquanto a conta existir. Se a assinatura for encerrada, guardamos por até 12 meses para permitir a reativação; antes disso, você pode pedir a exclusão pelo suporte. Registros de acesso (data, hora e IP): por 6 meses, como exige o Marco Civil da Internet (art. 15). Registros de pagamentos: pelo prazo da legislação fiscal. Dados de clientes de uma barbearia: enquanto a barbearia mantiver a conta, que pode exportá-los ou apagá-los a qualquer momento pelo painel. Depois desses prazos, os dados são apagados ou anonimizados.</p>
    <h2>8. Seus direitos</h2><p>Você pode pedir confirmação, acesso, correção, portabilidade, anonimização ou exclusão dos seus dados. Clientes de uma barbearia devem fazer o pedido à própria barbearia, que tem ferramentas no painel para exportar ou apagar os dados; também podem nos escrever.</p>
    <h2>9. Segurança</h2><p>Senhas protegidas por hash, conexões cifradas, separação dos dados de cada barbearia no banco, registro de ações sensíveis e cópias de segurança.</p>
    <p>Se acontecer um incidente de segurança que possa causar risco ou dano relevante às pessoas, avisamos a Autoridade Nacional de Proteção de Dados (ANPD) e os titulares afetados em até 3 dias úteis, como pede a Resolução CD/ANPD nº 15/2024, e as barbearias afetadas no mesmo prazo.</p>
    <h2>10. Alterações</h2><p>Esta política pode ser atualizada; mudanças relevantes serão avisadas no painel.</p></main>`, { user, desc: 'Política de privacidade.' });
}
/** Para quem é cada plano: resume o que cada um libera (migração 026). */
const PLAN_FOR: Record<string, string> = { essencial: 'Para organizar a agenda e lembrar o cliente.', profissional: 'Para quem tem equipe, caixa e comissão.', gestao: 'Para ver o mês inteiro em números.' };
/** Conta de exemplo com o preço real do plano do meio: 3 barbeiros × preço. */
function priceExample(plans: any[]) {
  const p = plans.filter((x) => x.per_professional && x.price_cents > 0)[1] ?? plans.find((x) => x.per_professional && x.price_cents > 0);
  return p ? h`<p class="price-example">Exemplo: 3 barbeiros no ${p.name} = 3 × ${brl(p.price_cents)} = <b>${brl(p.price_cents * 3)} por mês</b>. Trabalha sozinho? Paga por um barbeiro só.</p>` : '';
}
/** Cards de plano: os mesmos na página inicial e em /planos. */
function priceCards(plans: any[]) {
  return plans.map((p, i) => h`<article class="price-card ${i === 1 ? 'pick' : ''}">
      <h2>${p.name}</h2>
      <p class="pc-price">${p.price_cents > 0 ? h`${brl(p.price_cents)}${p.per_professional ? h`<small>por barbeiro / mês</small>` : h`<small>/mês</small>`}` : h`<span class="muted">Preço em definição</span>`}</p>
      ${PLAN_FOR[p.id] ? h`<p class="pc-for">${PLAN_FOR[p.id]}</p>` : ''}
      <p class="pc-trial">${p.trial_days} dias de teste grátis</p>
      <ul><li>${p.per_professional ? 'Paga só pelos barbeiros ativos' : p.max_professionals === 1 ? "1 profissional (só você)" : p.max_professionals ? `Até ${p.max_professionals} profissionais` : 'Profissionais ilimitados'}</li>${(p.features as string[]).map((f) => h`<li>${FEATURE[f] ?? f}${SOON.has(f) ? h` <span class="soon">em breve</span>` : ''}</li>`)}</ul>
      <a class="btn ${i === 1 ? 'primary' : ''} wide" href="/criar-conta?plano=${p.id}">Testar grátis</a></article>`);
}
export function plansPage(plans: any[], user: boolean, billingOpen = true) {
  const priced = plans.some((p) => p.price_cents > 0);
  const solo = plans.find((p) => p.per_professional && p.price_cents > 0);
  return shell(`Planos · ${PLATFORM.name}`, h`<main>
    <section class="wrap plans-head"><h1>Você paga por barbeiro, não por agendamento.</h1><p>Mensalidade fixa por barbeiro ativo, sem taxa por agendamento e sem fidelidade. Todos os planos começam com teste grátis, sem cartão.</p>${priceExample(plans)}${billingOpen ? '' : launchNotice}</section>
    <section class="wrap price-grid">${priceCards(plans)}</section>
    <section class="wrap faq"><h2>Perguntas frequentes</h2>
      <details><summary>Preciso de cartão para testar?</summary><p>Não. Você cria a conta, configura e testa. A cobrança só começa quando você escolhe assinar.</p></details>
      <details><summary>Como pago?</summary><p>Por enquanto, por Pix: você testa grátis e, quando quiser assinar, chama a gente no WhatsApp (botão no painel, em Assinatura), paga o plano por Pix e liberamos o mês. Nada é cobrado sem você escolher um plano, e nós nunca pedimos dados de cartão.</p></details>
      ${solo ? h`<details><summary>Trabalho sozinho. Quanto pago?</summary><p>Você paga por um barbeiro só. No ${solo.name}, fica ${brl(solo.price_cents)} por mês.</p></details>
      ` : ''}<details><summary>Posso trocar de plano?</summary><p>Sim. Para um plano maior vale na hora; para um menor, a partir da próxima mensalidade.</p></details>
      <details><summary>E se eu cancelar?</summary><p>O acesso continua até o fim do período pago. Seus dados ficam guardados caso queira voltar.</p></details>
      <details><summary>O que acontece se a mensalidade atrasar?</summary><p>Você recebe aviso no painel e tem alguns dias de tolerância. Depois disso a página de agendamento sai do ar até o pagamento.</p></details>
    </section>
    ${!priced ? h`<p class="wrap fine">Os valores ainda estão sendo definidos.</p>` : ''}
  </main>`, { user, desc: 'Planos e preços.' });
}

/** Página de pagamento do SIMULADOR: só existe em desenvolvimento, claramente marcada como teste. */
export function sandboxCheckout(ch: any) {
  return doc({ title: 'Pagamento de teste', css: ['site.css'], body: h`<main class="auth"><div class="auth-card sandbox">
    <p class="sandbox-tag">Ambiente de teste · nenhum valor é cobrado</p>
    <h1>${brl(ch.amount_cents)}</h1><p>Assinatura de <b>${ch.name}</b></p>
    ${ch.status !== 'pending' ? h`<p class="muted">Esta cobrança já foi processada (${ch.status}).</p>` : ''}
    <form method="post" action="/sandbox/pagar/${ch.id}/confirmed"><button class="btn primary wide">Simular pagamento aprovado</button></form>
    <form method="post" action="/sandbox/pagar/${ch.id}/failed"><button class="btn wide">Simular pagamento recusado</button></form>
    <p class="hint">Em produção, aqui fica a página do intermediador (Pix, boleto ou cartão). A assinatura só é liberada quando o aviso autenticado do pagamento chega ao servidor.</p>
  </div></main>` });
}

export function loginPage(o: { email?: string; error?: string; ok?: string }) {
  return shell(`Entrar · ${PLATFORM.name}`, h`<main class="auth"><form method="post" action="/entrar" class="auth-card">
    <h1>Entrar</h1>${o.ok ? h`<div class="flash ok" role="status">${o.ok}</div>` : ''}${flash(undefined, o.error)}
    <div class="field"><label for="em">E-mail</label><input class="input" id="em" name="email" type="email" autocomplete="email" required value="${o.email ?? ''}"></div>
    <div class="field"><label for="pw">Senha</label><input class="input" id="pw" name="password" type="password" autocomplete="current-password" required></div>
    <button class="btn primary wide">Entrar</button>
    <p class="alt"><a href="/esqueci">Esqueci minha senha</a></p>
    <p class="alt">Ainda não tem conta? <a href="/criar-conta">Criar minha barbearia</a></p>
  </form></main>`);
}

export function forgotPage(o: { email?: string; error?: string; sent?: boolean }) {
  return shell(`Recuperar senha · ${PLATFORM.name}`, h`<main class="auth">${o.sent
    ? h`<div class="auth-card"><h1>Confira seu e-mail</h1>
        <p>Se existir uma conta com esse e-mail, enviamos um link para criar uma senha nova. Ele vale por 1 hora e funciona uma vez só.</p>
        <p class="hint">Não chegou em alguns minutos? Veja a caixa de spam ou <a href="/esqueci">peça de novo</a>.</p>
        <p class="alt"><a href="/entrar">Voltar para o login</a></p></div>`
    : h`<form method="post" action="/esqueci" class="auth-card">
        <h1>Esqueci minha senha</h1>${flash(undefined, o.error)}
        <p>Informe o e-mail da sua conta. Mandamos um link para você criar uma senha nova.</p>
        <div class="field"><label for="em">E-mail</label><input class="input" id="em" name="email" type="email" autocomplete="email" required value="${o.email ?? ''}"></div>
        <button class="btn primary wide">Enviar link</button>
        <p class="alt"><a href="/entrar">Voltar para o login</a></p>
      </form>`}</main>`);
}

export function resetPage(o: { token: string; valid: boolean; error?: string }) {
  return shell(`Nova senha · ${PLATFORM.name}`, h`<main class="auth">${o.valid
    ? h`<form method="post" action="/redefinir/${o.token}" class="auth-card">
        <h1>Crie uma senha nova</h1>${flash(undefined, o.error)}
        <div class="field"><label for="pw">Senha nova</label><input class="input" id="pw" name="password" type="password" autocomplete="new-password" minlength="8" required aria-describedby="pw-h"><small class="hint" id="pw-h">Pelo menos 8 caracteres. Uma frase curta é mais fácil de lembrar e mais difícil de adivinhar.</small></div>
        <div class="field"><label for="pw2">Repita a senha</label><input class="input" id="pw2" name="confirm" type="password" autocomplete="new-password" minlength="8" required></div>
        <button class="btn primary wide">Salvar senha</button>
        <p class="hint">Ao salvar, você sai de todos os aparelhos e entra de novo com a senha nova.</p>
      </form>`
    : h`<div class="auth-card"><h1>Link vencido</h1>${flash(undefined, o.error)}
        <p>Este link de senha já foi usado ou passou de 1 hora. Peça outro, leva um minuto.</p>
        <a class="btn primary wide" href="/esqueci">Pedir outro link</a></div>`}</main>`);
}

export function signupPage(o: { trialDays?: number; v?: Record<string, string>; errors?: Record<string, string>; error?: string; host: string; unavailable?: boolean; plan?: { id: string; name: string } }) {
  const v = o.v ?? {}, e = o.errors ?? {};
  const err = (k: string) => e[k] ? h`<small class="ferr" id="${k}-err">${e[k]}</small>` : '';
  const inv = (k: string) => e[k] ? h`aria-invalid="true" aria-describedby="${k}-err"` : '';
  const planId = o.plan?.id ?? v.plano ?? '';
  const niche: Niche = isNiche(v.niche) ? v.niche : 'barbearia', w = words(niche);
  return shell(`Criar conta · ${PLATFORM.name}`, h`<main class="auth"><form method="post" action="/criar-conta" class="auth-card wide-card" novalidate>
    <h1>Criar ${w.minha}</h1>
    ${o.unavailable ? h`<p class="flash err" role="alert">O cadastro está pausado no momento. Novas contas estão indisponíveis.</p>` : h`<p class="lead">${o.trialDays ? `${o.trialDays} dias grátis, sem cartão. ` : ''}Leva dois minutos: serviços e horários já vêm sugeridos, você ajusta e publica a página quando estiver do seu jeito.</p>`}
    ${o.plan ? h`<p class="plan-picked">Plano escolhido: <b>${o.plan.name}</b></p>` : ''}
    ${planId ? h`<input type="hidden" name="plano" value="${planId}">` : ''}
    ${flash(undefined, o.error && !Object.keys(e).length ? o.error : undefined)}
    <fieldset><legend>Você</legend>
      <div class="field"><label for="nm">Seu nome</label><input class="input" id="nm" name="name" autocomplete="name" required value="${v.name ?? ''}" ${inv('name')}>${err('name')}</div>
      <div class="field"><label for="em">E-mail</label><input class="input" id="em" name="email" type="email" autocomplete="email" required value="${v.email ?? ''}" ${inv('email')}>${err('email')}</div>
      <div class="field"><label for="pw">Senha</label><input class="input" id="pw" name="password" type="password" autocomplete="new-password" minlength="8" required ${inv('password')}><small class="hint">Pelo menos 8 caracteres.</small>${err('password')}</div>
    </fieldset>
    <fieldset><legend>O seu negócio</legend>
      <div class="field"><label for="ni">Tipo de negócio</label><select class="input" id="ni" name="niche" ${inv('niche')}>${NICHES.map((n) => h`<option value="${n}" ${n === niche ? 'selected' : ''}>${NICHE[n].label}</option>`)}</select><small class="hint">Define as palavras do painel e os serviços sugeridos. Dá para trocar depois.</small>${err('niche')}</div>
      <div class="field"><label for="sn">Nome ${w.da}</label><input class="input" id="sn" name="shopName" required value="${v.shopName ?? ''}" ${inv('shopName')}>${err('shopName')}</div>
      <div class="field"><label for="shop-slug">Endereço da sua página</label><div class="slug"><span>${o.host}/b/</span><input class="input" id="shop-slug" name="slug" value="${v.slug ?? ''}" placeholder="${normalizeSlug(w.sua)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-form-type="other" ${inv('slug')}></div><small class="hint">Pode escrever com maiúscula ou colar o site, a gente ajusta. Se deixar em branco, usamos o nome.</small>${err('slug')}</div>
    </fieldset>
    <button class="btn primary wide">Criar ${w.shop}</button>
    <p class="hint terms">Ao criar a conta você concorda com os <a href="/termos" target="_blank">Termos de uso</a> e a <a href="/privacidade" target="_blank">Política de privacidade</a>. Não pedimos cartão para testar.</p>
    <p class="alt">Já tem conta? <a href="/entrar">Entrar</a></p>
  </form></main>`);
}

export function choosePage(shops: { slug: string; name: string; role: string }[]) {
  return shell(`Suas barbearias · ${PLATFORM.name}`, h`<main class="auth"><div class="auth-card"><h1>Suas barbearias</h1>
    ${shops.length ? h`<ul class="choose">${shops.map((s) => h`<li><a href="/app/s/${s.slug}">${s.name}${ICON.right}</a></li>`)}</ul>` : h`<p>Sua conta ainda não está ligada a nenhuma barbearia.</p><a class="btn primary" href="/criar-conta">Criar barbearia</a>`}
    <form method="post" action="/sair"><button class="btn ghost">Sair</button></form></div></main>`, { user: true });
}

export function errorPage(status: number, message: string) {
  return shell(status === 404 ? 'Página não encontrada' : 'Algo deu errado', h`<main class="center-msg"><h1>${status === 404 ? 'Página não encontrada' : status === 403 ? 'Sem permissão' : 'Algo deu errado'}</h1><p>${message}</p><a class="btn" href="/">Voltar ao início</a></main>`);
}

/* ---------- páginas de cada nicho: mesmo layout do site, textos do nicho, serviços sugeridos reais ---------- */
const LANDING: Record<Exclude<Niche, 'barbearia'>, { kicker: string; h1: string; lede: string; desc: string }> = {
  salao: { kicker: 'Sistema para salão de beleza', h1: 'A agenda do salão sem troca de mensagem.',
    lede: 'A cliente escolhe o serviço, a profissional e o horário pelo link. No balcão, você vê o dia de cada profissional, fecha a comanda e já sabe a comissão de cada uma.',
    desc: 'Agenda online, lembretes por WhatsApp, caixa e comissão para salões de beleza. Sem taxa por agendamento.' },
  unhas: { kicker: 'Sistema para manicure, nail designer e sobrancelha', h1: 'Sua agenda de unhas sem responder mensagem por mensagem.',
    lede: 'A cliente marca pé e mão, alongamento ou sobrancelha pelo link, com o tempo certo de cada serviço. Na véspera, você manda o lembrete pelo seu WhatsApp com um toque.',
    desc: 'Agenda online, lembretes por WhatsApp e caixa para manicures, nail designers e designers de sobrancelha.' },
  estetica: { kicker: 'Sistema para clínica de estética', h1: 'A agenda da clínica organizada do primeiro ao último horário.',
    lede: 'Cada esteticista com a própria agenda e escala. A cliente marca pelo link e recebe o lembrete na véspera pelo WhatsApp da clínica. No fim do dia, o caixa mostra quanto entrou em cada forma de pagamento.',
    desc: 'Agenda online, lembretes por WhatsApp, caixa e comissão para clínicas de estética.' },
  tatuagem: { kicker: 'Sistema para estúdio de tatuagem', h1: 'Sessões marcadas pelo link, com o tempo certo de cada uma.',
    lede: 'Sessões curtas e longas na mesma agenda, cada tatuador com a sua. O cliente escolhe um horário livre, recebe o lembrete na véspera e pode remarcar pelo link.',
    desc: 'Agenda online, lembretes por WhatsApp, caixa e comissão para estúdios de tatuagem.' },
  pet: { kicker: 'Sistema para banho e tosa', h1: 'Banho e tosa com hora marcada pelo link.',
    lede: 'O tutor escolhe o serviço e o horário pelo celular, sem baixar nada. Na véspera, você manda o lembrete pelo WhatsApp do pet shop. No balcão, fecha a comanda e já sabe a comissão de cada tosador.',
    desc: 'Agenda online, lembretes por WhatsApp, caixa e comissão para banho e tosa.' },
};
export function nichePage(n: Exclude<Niche, 'barbearia'>, o: { trialDays: number; user: boolean; plans: any[]; billingOpen?: boolean }) {
  const L = LANDING[n], w = words(n), signup = `/criar-conta?nicho=${n}`;
  const fromPrice = Math.min(...o.plans.map((p: any) => p.price_cents).filter((v: number) => v > 0), Infinity); const perPro = o.plans.some((p: any) => p.per_professional);
  const client = n === 'pet' ? 'O tutor' : 'O cliente';
  return shell(`${PLATFORM.name} · ${L.kicker.toLowerCase()}`, h`
  <main class="niche-page n-${n}">
    <section class="hero"><div class="wrap hero-grid">
      <div class="hero-copy">
        <p class="kicker">${L.kicker}</p>
        <h1>${L.h1}</h1>
        <p class="lede">${L.lede}</p>
        ${o.billingOpen === false ? launchNotice : ''}
        <div class="cta"><a class="btn red lg" href="${signup}">Criar ${w.minha}</a><a class="btn line lg" href="/planos">Ver preços</a></div>
        <ul class="promises">${Number.isFinite(fromPrice) ? h`<li>A partir de ${brl(fromPrice)}${perPro ? ' por barbeiro' : ''}/mês</li>` : ''}<li>${o.trialDays} dias grátis</li><li>Sem cartão para testar</li><li>Sem taxa por agendamento</li></ul>
      </div>
      <section class="nmenu" aria-labelledby="nmenu-h">
        <h2 class="nmenu-h" id="nmenu-h">Serviços que já vêm sugeridos no cadastro</h2>
        <ul>${w.services.map(([name, desc, min, cents]) => h`<li><span><b>${name}</b><small>${desc}</small></span><span class="nm-r"><b>${brl(cents)}</b><small>${min} min</small></span></li>`)}</ul>
        <p class="nmenu-note">Exemplos para começar. Você muda nome, tempo e preço antes de publicar.</p>
      </section>
    </div></section>

    <section class="plain"><div class="wrap">
      <h2>O que você usa no dia a dia.</h2>
      <div class="plain-grid">
        <div><h3>Agenda de cada ${w.pro}</h3><p>Cada ${w.pro} tem a própria coluna, escala e pausas. Quem chega sem marcar entra no próximo horário livre.</p></div>
        <div><h3>Link de agendamento</h3><p>${client} escolhe serviço, ${w.pro} e horário no navegador do celular. Mais de um serviço soma tempo e valor.</p></div>
        <div><h3>Lembrete pelo WhatsApp</h3><p>Na véspera, um toque abre o WhatsApp ${w.da} com a mensagem e o link para confirmar, remarcar ou cancelar.</p></div>
        <div><h3>Caixa e comissão</h3><p>Fecha a comanda em Pix, dinheiro ou cartão. A comissão de cada ${w.pro} sai calculada a cada comanda.</p></div>
      </div>
    </div></section>

    <section class="closing"><div class="wrap closing-grid">
      <h2>Monte hoje a agenda de amanhã.</h2>
      <div><p>Crie a conta, confira os serviços e horários que já vêm sugeridos e publique a página quando estiver do seu jeito.</p>
      <a class="btn white lg" href="${signup}">Criar ${w.minha}</a></div>
    </div></section>
  </main>`, { desc: L.desc + ' Teste grátis.', user: o.user });
}

/* ---------- página inicial nova (prévia em /novo): escura, de letreiro, para comparar com a atual ---------- */
export function homeNovo(o: { trialDays: number; user: boolean; plans: any[]; billingOpen?: boolean }) {
  const fromPrice = Math.min(...o.plans.map((p: any) => p.price_cents).filter((v: number) => v > 0), Infinity);
  const perPro = o.plans.some((p: any) => p.per_professional), hasFrom = Number.isFinite(fromPrice), priced = o.plans.some((p) => p.price_cents > 0);
  const day: [string, string, string, Safe][] = [
    ['14:20', 'Bate o olho e já sabe quem é o próximo.', 'A linha do dia de cada barbeiro, com pausas, folgas e o próximo horário livre para encaixar quem chega sem marcar.',
      shot({ src: 'demo-hoje.jpg', w: 2096, h: 1252, alt: 'Tela Hoje do painel com o próximo cliente e a linha do dia de cada barbeiro', mob: { src: 'demo-hoje-celular.jpg', w: 780, h: 1688 } })],
    ['15:00', 'Atendeu, fechou a comanda.', 'Serviço extra, pomada, desconto e pagamento em Pix, dinheiro com troco, débito, crédito ou dividido em dois.',
      shot({ src: 'demo-comanda.jpg', w: 682, h: 864, alt: 'Comanda de um corte de 45 reais com as formas de pagamento' })],
    ['19:00', 'Lembra os clientes de amanhã.', 'Um toque abre o WhatsApp da barbearia com a mensagem pronta. O cliente confirma, remarca ou cancela pelo link, e o horário volta para a agenda.',
      shot({ src: 'demo-lembretes.jpg', w: 1416, h: 768, alt: 'Lista de lembretes de amanhã com o botão WhatsApp de cada cliente', mob: { src: 'demo-lembretes-celular.jpg', w: 780, h: 1688 } })],
    ['20:00', 'Fecha o caixa. A comissão já está feita.', 'O caixa mostra quanto entrou em cada forma e quanto devia ter na gaveta. Cada barbeiro vê a dele no celular; você vê a de todos.',
      shot({ src: 'demo-comissao.jpg', w: 1148, h: 750, alt: 'Comissões do mês por barbeiro' })],
  ];
  return doc({ title: `${PLATFORM.name} · agenda, lembretes, caixa e comissão para barbearias`, css: ['novo.css'], fonts: [], scripts: ['forms.js'], bodyClass: 'novo', noindex: true, body: h`
  <header class="n-top"><div class="n-wrap">
    <a class="n-brand" href="/novo" aria-label="${PLATFORM.name}, início">${LOGO}<span>${PLATFORM.name}</span></a>
    <nav aria-label="Principal"><a class="n-hide" href="#dia">Como funciona</a><a class="n-hide" href="#precos">Preços</a>
      ${o.user ? h`<a class="n-btn sm" href="/app">Meu painel</a>` : h`<a href="/entrar">Entrar</a><a class="n-btn sm" href="/criar-conta">Testar grátis</a>`}</nav>
  </div></header>
  <main>
    <section class="n-hero"><div class="n-wrap n-hero-grid">
      <div>
        <p class="n-kicker">Sistema para barbearia</p>
        <h1>Chega de parar o <em>corte</em> para responder mensagem.</h1>
        <p class="n-lede">Seu cliente escolhe o barbeiro e o horário pelo link, sem baixar nada, e remarca sozinho. Na véspera, um toque abre o WhatsApp da barbearia com o lembrete pronto.</p>
        ${o.billingOpen === false ? launchNotice : ''}
        <div class="n-cta"><a class="n-btn lg" href="/criar-conta">Criar minha barbearia</a><a class="n-link" href="/exemplo">Ver uma barbearia de exemplo</a></div>
        <p class="n-facts">${hasFrom ? h`<span>A partir de ${brl(fromPrice)}${perPro ? ' por barbeiro' : ''}/mês</span>` : ''}<span>${o.trialDays} dias grátis</span><span>Sem cartão</span><span>Sem taxa por agendamento</span></p>
      </div>
      <div class="n-stage" aria-label="Exemplo: o cliente escolhe o horário e recebe o lembrete">
        <figure class="n-phone">${shot({ src: 'demo-cliente-horario.jpg', w: 780, h: 1688, alt: 'Página de agendamento no celular do cliente, com os horários livres de amanhã', eager: true })}</figure>
        <div class="n-ticket" aria-hidden="true"><small>WhatsApp da barbearia · véspera</small><p>Olá, Caio! Passando para lembrar do seu horário <b>amanhã às 15:00</b> na Navalha &amp; Co. com Diego.</p><p class="n-ticket-link">Confirmar · Remarcar · Cancelar</p></div>
      </div>
    </div></section>

    <div class="n-band" aria-hidden="true"></div>

    <section class="n-day" id="dia"><div class="n-wrap">
      <p class="n-kicker">Um dia na barbearia</p>
      <h2>Do primeiro corte ao caixa fechado.</h2>
      <ol class="n-timeline">${day.map(([hour, title, text, img]) => h`<li><div class="n-hour">${hour.slice(0, 2)}<em>:</em>${hour.slice(3)}</div><div class="n-step"><h3>${title}</h3><p>${text}</p><figure class="n-shot">${img}</figure></div></li>`)}</ol>
    </div></section>

    <section class="n-prices" id="precos"><div class="n-wrap">
      <p class="n-kicker">Tabela</p>
      <h2>Você paga por barbeiro.<br>Não por agendamento.</h2>
      ${priced ? h`<ul class="n-menu">${o.plans.map((p: any, i: number) => h`<li class="${i === 1 ? 'pick' : ''}"><a href="/criar-conta?plano=${p.id}"><span class="n-menu-name">${p.name}</span><span class="n-dots"></span><span class="n-menu-price">${p.price_cents > 0 ? brl(p.price_cents) : 'a definir'}</span></a><small>${PLAN_FOR[p.id] ?? ''}${p.per_professional && p.price_cents > 0 ? ' Por barbeiro, por mês.' : ''}</small></li>`)}</ul>
        ${priceExample(o.plans)}` : h`<p class="n-lede">Os preços ainda estão sendo definidos. Você testa por ${o.trialDays} dias sem cartão.</p>`}
      <p class="n-more"><a class="n-link" href="/planos">Ver tudo o que vem em cada plano</a></p>
    </div></section>

    <section class="n-plain"><div class="n-wrap">
      <h2>Sem letra miúda.</h2>
      <div class="n-plain-grid">
        <div><h3>Sem taxa por agendamento</h3><p>Mensalidade fixa. Marcou cem horários no mês? Paga o mesmo.</p></div>
        <div><h3>Sem fidelidade</h3><p>Sem multa e sem contrato. Seus dados ficam guardados se quiser voltar.</p></div>
        <div><h3>Os clientes são seus</h3><p>Nome, WhatsApp e histórico ficam com a sua barbearia.</p></div>
        <div><h3>O cliente não baixa nada</h3><p>Ele marca pelo link no navegador do celular.</p></div>
      </div>
    </div></section>

    <section class="n-final"><div class="n-wrap">
      <h2>Cadeira cheia.<br><em>Celular quieto.</em></h2>
      <a class="n-btn lg" href="/criar-conta">Criar minha barbearia</a>
      <p>${o.trialDays} dias grátis, sem cartão.</p>
    </div></section>
  </main>
  <footer class="n-foot"><div class="n-wrap"><a class="n-brand" href="/novo">${LOGO}<span>${PLATFORM.name}</span></a>
    <nav aria-label="Rodapé"><a href="/planos">Preços</a><a href="/exemplo">Barbearia de exemplo</a><a href="/contato">Contato</a><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a></nav></div></footer>` });
}

/* ---------- página inicial (versão escolhida pelo dono: ChatGPT + Bricolage) ---------- */
const HOME_HTML = readFileSync(new URL('./home.html', import.meta.url), 'utf8');
/** O que cada recurso libera, curto, para a tabela de preços da página inicial. */
const FEATURE_SHORT: Record<string, string> = { agenda: 'Agenda de cada barbeiro', pagina_publica: 'Link de agendamento com a sua marca', servicos: 'Serviços e preços', equipe: 'Acesso separado para cada um', lembretes: 'Lembrete no WhatsApp: o cliente confirma ou remarca', clientes: 'Clientes e histórico', caixa: 'Caixa, comandas e fechamento do dia', comissoes: 'Comissão de cada barbeiro calculada', relatorios: 'Financeiro do mês: faturamento e ticket médio', suporte_prioritario: 'Suporte prioritário no WhatsApp' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function homePage(o: { trialDays: number; user: boolean; plans: any[]; billingOpen?: boolean }) {
  const priced = o.plans.filter((p) => p.price_cents > 0);
  const cards = o.plans.map((p, i) => {
    const feats = (p.features as string[]).filter((f) => !SOON.has(f));
    const who = p.per_professional ? 'Paga só pelos barbeiros ativos' : p.max_professionals === 1 ? '1 profissional (só você)' : p.max_professionals ? `Até ${p.max_professionals} profissionais` : 'Profissionais ilimitados';
    return `<article class="card${i === 1 ? ' pick' : ''}">
            <h3>${esc(p.name)}</h3>
            <p class="c-price">${p.price_cents > 0 ? `${esc(brl(p.price_cents))}<small>${p.per_professional ? 'por barbeiro / mês' : '/mês'}</small>` : 'Preço em definição'}</p>
            ${PLAN_FOR[p.id] ? `<p class="c-for">${esc(PLAN_FOR[p.id])}</p>` : ''}
            <p class="c-trial">${Number(p.trial_days) || 0} dias de teste grátis</p>
            ${p.price_cents > 0 ? `<p class="c-total" data-cents="${Number(p.price_cents)}" data-per="${p.per_professional ? 1 : 0}" aria-live="polite"></p>` : ''}
            <ul><li>${esc(who)}</li>${feats.map((f) => `<li>${esc(FEATURE[f] ?? f)}</li>`).join('')}</ul>
            <a class="c-btn" href="/criar-conta?plano=${esc(p.id)}">Testar grátis</a>
          </article>`;
  }).join('\n');
  const mid = priced.filter((x) => x.per_professional)[1] ?? priced[0];
  const example = mid ? `<p class="cards-example">Exemplo: 3 barbeiros no ${esc(mid.name)} = <strong>${esc(brl(mid.price_cents * 3))} por mês</strong>. Trabalha sozinho? Paga por um barbeiro só.</p>` : '';
  const min = priced.length ? brl(Math.min(...priced.map((p) => p.price_cents))) : '';
  let html = HOME_HTML
    .replace('<!--CARTOES-->', `<div class="calc" data-calc hidden><span>Quantos barbeiros?</span><button type="button" data-step="-1" aria-label="Menos um barbeiro">−</button><input type="number" inputmode="numeric" min="1" max="50" value="3" aria-label="Quantidade de barbeiros"><button type="button" data-step="1" aria-label="Mais um barbeiro">+</button><b data-n></b></div><div class="cards">${cards}</div>${example}`)
    .replace(/R\$ 44,90/g, min || 'R$ 44,90')
    .replace(/14 dias grátis/g, `${o.trialDays || 14} dias grátis`)
    .replace(/grátis por 14 dias/g, `grátis por ${o.trialDays || 14} dias`);
  /* cada ramo na língua dele (revisado com ChatGPT e Gemini): título curto, rótulo e exemplo da anotação do cliente */
  const NC: Partial<Record<Niche, [title: string, label: string, note: string]>> = {
    salao: ['Salão de beleza', 'Preferência da cliente', 'Coloração no tom 7.1. Escova com as pontas para dentro.'],
    unhas: ['Unhas e sobrancelhas', 'Preferência da cliente', 'Formato amendoado, esmalte nude e sobrancelha natural.'],
    estetica: ['Clínica de estética', 'Cuidados com a pele', 'Pele sensível: evitar ácidos.'],
    tatuagem: ['Estúdio de tatuagem', 'Ideia da tattoo', 'Fineline, uns 8 cm, no antebraço esquerdo.'],
    pet: ['Banho e tosa', 'Cuidados com o pet', 'Thor, shih-tzu. Tem medo do secador.'],
  };
  const nicheCard = (n: Niche) => { const x = NICHE[n]; const [title, label, note] = NC[n] ?? [x.label, 'Anotação no cliente', x.ph.note]; const min = (m: number) => m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
    return `<li class="nc"><a href="/${n}"><h3>${esc(title)}</h3>
      <ul class="nc-svc">${x.services.slice(0, 3).map(([name, , d, c]) => `<li><span>${esc(name)}</span><small>${min(d)}</small><b>${esc(brl(c))}</b></li>`).join('')}</ul>
      <p class="nc-note"><small>${esc(label)}</small>“${esc(note)}”</p>
      <span class="nc-go">Conhecer o Cadeira para ${esc(title.toLowerCase())} →</span></a></li>`; };
  const niches = `<section class="other-niches" aria-labelledby="nichos-t"><div class="wrap"><h2 id="nichos-t">Não é barbearia?</h2><p class="on-lede">O mesmo sistema, com as palavras e os serviços do seu ramo. Você já começa com estes serviços prontos no cadastro, anota o que cada cliente prefere e muda o que quiser.</p><ul class="nc-grid">${NICHES.filter((n) => n !== 'barbearia').map(nicheCard).join('')}</ul></div></section>`;
  const td = o.trialDays || 14;
  const start = `<section class="start" aria-labelledby="comecar-t"><div class="wrap"><h2 id="comecar-t">Começa hoje, atende amanhã.</h2><ol>
      <li><h3>Crie a conta</h3><p>Seu nome, e-mail, uma senha e o nome da barbearia. Sem cartão e sem falar com vendedor.</p></li>
      <li><h3>Confira serviços e barbeiros</h3><p>Corte, barba e corte e barba já vêm prontos. Ajuste preço, duração e o horário de cada barbeiro.</p></li>
      <li><h3>Mande o link</h3><p>Coloque o link na bio do Instagram e mande no WhatsApp. O cliente marca sozinho, sem baixar nada.</p></li>
    </ol><a class="s-cta" href="/criar-conta">Criar minha barbearia →</a></div></section>`;
  const QA: [string, string][] = [
    ['Preciso de cartão para testar?', `Não. São ${td} dias usando com a sua agenda de verdade. Se não servir, é só não assinar.`],
    ['O cliente precisa baixar aplicativo?', 'Não. Ele marca pelo link da barbearia, no navegador do celular. Coloque o link na bio do Instagram e mande no WhatsApp.'],
    ['O lembrete sai sozinho?', 'É um toque por cliente: o sistema monta a mensagem com o horário e o link e abre o WhatsApp da barbearia, você só envia. Não tem custo por mensagem.'],
    ['Se o cliente cancelar ou remarcar, eu fico sabendo?', 'Sim. O cancelamento ou a troca aparece na agenda do painel, e o horário volta a ficar livre para outro cliente marcar.'],
    ['Funciona com mais de um barbeiro?', 'Sim. Cada um tem a própria coluna na agenda, a própria escala e, se você quiser, o próprio acesso, vendo só a agenda e a comissão dele.'],
    ['Preciso ter CNPJ?', 'Não. Dá para assinar com CPF ou com CNPJ.'],
    ['Tem fidelidade ou multa? Como cancelo?', 'Não tem fidelidade nem multa. Se não renovar, o acesso continua até o fim do período pago e seus dados ficam guardados se quiser voltar.'],
    ['Os dados dos meus clientes são de quem?', 'Da sua barbearia. Quando um cliente pedir, você exporta ou apaga os dados dele pelo painel, como prevê a LGPD.'],
  ];
  const faq = `<section class="faq" aria-labelledby="faq-t"><div class="wrap"><h2 id="faq-t">Perguntas de quem está pensando em testar</h2><div class="faq-list">${QA.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div></div></section>`;
  const roles = `<section class="roles" aria-labelledby="acessos-t"><div class="wrap"><h2 id="acessos-t">Cada um entra com o próprio acesso.</h2><p class="r-lede">O barbeiro vê a agenda e a comissão dele. A recepção cuida da agenda e do caixa. O dono vê tudo. Quem não tem permissão não abre a tela, nem digitando o endereço.</p><p class="r-hint" aria-hidden="true">Arraste a tabela para o lado →</p><div class="r-scroll" tabindex="0" role="region" aria-label="O que cada função vê"><table><thead><tr><th scope="col">O que vê</th><th scope="col">Dono</th><th scope="col">Gerente</th><th scope="col">Recepção</th><th scope="col">Barbeiro</th></tr></thead><tbody>${ROLES_TABLE.map(([what, ...cells]) => `<tr><th scope="row">${esc(what)}</th>${cells.map((c) => `<td${c === 'Não' ? ' class="no"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></section>`;
  const closing = `<section class="closing-band" aria-labelledby="fim-t"><div class="wrap"><h2 id="fim-t">Monte hoje a agenda de amanhã.</h2><div><p>Crie a conta, confira os serviços e horários que já vêm sugeridos e publique a página quando estiver do seu jeito.</p><a href="/criar-conta">Criar minha barbearia →</a></div></div></section>`;
  html = html.replace('<footer class="footer">', roles + '\n' + start + '\n' + faq + '\n' + niches + '\n' + closing + '\n  <footer class="footer">')
    .replace('</body>', '<script src="/static/precos.js" defer></script>\n</body>')
    .replace('</head>', '<meta name="color-scheme" content="light dark"><meta name="darkreader-lock"><script src="/static/modo.js?v=' + ASSET_V + '"></script><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/static/img/apple-touch-icon.png"><link rel="icon" href="/favicon.ico" type="image/svg+xml"><meta property="og:locale" content="pt_BR"><meta property="og:type" content="website"><meta property="og:title" content="Cadeira — Sistema para barbearias">\n</head>');
  if (o.user) html = html.replace(/href="\/entrar"([^>]*)>\s*Entrar/g, 'href="/app"$1>Abrir o painel');
  return html;
}
