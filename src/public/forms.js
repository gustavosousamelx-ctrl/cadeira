// Site e página da barbearia: evita enviar o mesmo formulário duas vezes (toque duplo no celular, internet lenta).
// Não desativa o botão (o valor dele precisa ir junto); só ignora o segundo envio e mostra que está aguardando.
(() => {
  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (!(f instanceof HTMLFormElement) || f.method.toLowerCase() !== 'post') return;
    if (f.dataset.sent) { e.preventDefault(); return; }
    f.dataset.sent = '1';
    const b = e.submitter;
    if (b) b.setAttribute('aria-busy', 'true');
    setTimeout(() => { delete f.dataset.sent; if (b) b.removeAttribute('aria-busy'); }, 8000);
  });
  // voltar pelo navegador não deixa o formulário travado
  window.addEventListener('pageshow', () => document.querySelectorAll('form[data-sent]').forEach((f) => { delete f.dataset.sent; f.querySelectorAll('[aria-busy]').forEach((b) => b.removeAttribute('aria-busy')); }));

  // Endereço da página: vai normalizando o que a pessoa digita (maiúscula, acento, .com.br, etc.).
  const slugInput = document.querySelector('#shop-slug, input[name="slug"]');
  if (slugInput instanceof HTMLInputElement) {
    const normalizeSlug = (v) => {
      let t = String(v ?? '').trim().toLowerCase();
      t = t.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
      t = t.replace(/^www\./, '');
      t = t.replace(/[/?#].*$/, '');
      t = t.replace(/:\d+$/, '');
      t = t.replace(/\.+$/, '');
      t = t.replace(/\.(com\.br|net\.br|org\.br|com|net|org|app|dev|io|co|info|biz|br)$/i, '');
      t = t.normalize('NFD').replace(/\p{M}/gu, '');
      t = t.replace(/&/g, 'e');
      t = t.replace(/[\s._]+/g, '-').replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
      if (t.length > 40) t = t.slice(0, 40).replace(/-+$/g, '');
      return t;
    };
    const apply = () => {
      const next = normalizeSlug(slugInput.value);
      if (slugInput.value !== next) slugInput.value = next;
    };
    slugInput.addEventListener('input', apply);
    slugInput.addEventListener('blur', apply);
    slugInput.form?.addEventListener('submit', apply);
  }
})();

// serviço principal (rádio): tocar de novo no escolhido desmarca
(() => {
  let was = null;
  document.addEventListener('pointerdown', (e) => { const i = e.target.closest?.('label.item')?.querySelector('input[type=radio]'); was = i && i.checked ? i : null; });
  document.addEventListener('click', (e) => { const i = e.target.closest?.('label.item')?.querySelector('input[type=radio]'); if (i && i === was) { was = null; setTimeout(() => { i.checked = false; i.dispatchEvent(new Event('change', { bubbles: true })); }, 0); } });
})();

// agenda pública: a fileira de dias mostra o dia escolhido (não volta para o primeiro)
(() => {
  const on = document.querySelector('.days .on');
  if (!on) return;
  const row = on.parentElement;
  row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
})();

// cardápio: total na barra de baixo e adicional que já vem no combo fica desmarcado e apagado
(() => {
  const form = document.querySelector('form.menu-form:not(.slot-form)');
  if (!form) return;
  const hint = form.querySelector('.bar .hint');
  const inputs = [...form.querySelectorAll('input[name=s][data-price]')];
  if (!hint || !inputs.length) return;
  const norm = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const words = (t) => norm(t).split(/[^a-z]+/).filter((w) => w.length > 2);
  const brl = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
  const dur = (m) => m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') : '');
  const update = () => {
    const main = inputs.find((i) => i.type === 'radio' && i.checked);
    const inMain = main ? new Set(words(main.dataset.name)) : new Set();
    for (const i of inputs) {
      if (i.type !== 'checkbox') continue;
      const w = words(i.dataset.name), incl = !!main && w.length > 0 && w.every((x) => inMain.has(x));
      if (incl && i.checked) i.checked = false;
      i.disabled = incl; i.closest('.item').classList.toggle('incl', incl);
    }
    const on = inputs.filter((i) => i.checked);
    if (!on.length) { hint.textContent = 'Escolha ao menos um serviço'; return; }
    const p = on.reduce((s, i) => s + Number(i.dataset.price), 0), m = on.reduce((s, i) => s + Number(i.dataset.min), 0);
    hint.innerHTML = '<b>' + brl(p) + '</b> · ' + dur(m);
  };
  form.addEventListener('change', update);
  update();
})();
