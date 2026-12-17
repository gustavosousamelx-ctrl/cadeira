// Modo claro/escuro da página de agendamento. Padrão: claro. A escolha fica salva no aparelho.
(function () {
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem('cadeira-modo'); } catch (e) {}
  if (saved === 'escuro') root.setAttribute('data-modo', 'escuro');
  function sync(btn) {
    if (btn.length !== undefined) { for (var i = 0; i < btn.length; i++) sync(btn[i]); return; }
    var dark = root.getAttribute('data-modo') === 'escuro';
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.setAttribute('aria-label', dark ? 'Mudar para o modo claro' : 'Mudar para o modo escuro');
    btn.title = dark ? 'Modo claro' : 'Modo escuro';
  }
  document.addEventListener('DOMContentLoaded', function () {
    var all = document.querySelectorAll('[data-modo-btn]');
    var btn = all[0];
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modo-btn modo-float';
      btn.setAttribute('data-modo-btn', '');
      btn.innerHTML = '<svg class="lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg><svg class="sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
      document.body.appendChild(btn);
      all = [btn];
    }
    for (var i = 0; i < all.length; i++) { all[i].hidden = false; all[i].addEventListener('click', toggle); }
    sync(all);
    function toggle() {
      var dark = root.getAttribute('data-modo') !== 'escuro';
      if (dark) root.setAttribute('data-modo', 'escuro'); else root.removeAttribute('data-modo');
      try { localStorage.setItem('cadeira-modo', dark ? 'escuro' : 'claro'); } catch (e) {}
      sync(all);
    }
  });
})();
