// Modo claro/escuro da página de agendamento. Padrão: claro. A escolha fica salva no aparelho.
(function () {
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem('cadeira-modo'); } catch (e) {}
  if (saved === 'escuro') root.setAttribute('data-modo', 'escuro');
  function sync(btn) {
    var dark = root.getAttribute('data-modo') === 'escuro';
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.setAttribute('aria-label', dark ? 'Mudar para o modo claro' : 'Mudar para o modo escuro');
    btn.title = dark ? 'Modo claro' : 'Modo escuro';
  }
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.querySelector('[data-modo-btn]');
    if (!btn) return;
    btn.hidden = false;
    sync(btn);
    btn.addEventListener('click', function () {
      var dark = root.getAttribute('data-modo') !== 'escuro';
      if (dark) root.setAttribute('data-modo', 'escuro'); else root.removeAttribute('data-modo');
      try { localStorage.setItem('cadeira-modo', dark ? 'escuro' : 'claro'); } catch (e) {}
      sync(btn);
    });
  });
})();
