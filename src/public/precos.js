/* Página inicial: "Quantos barbeiros?" atualiza o total por mês de cada plano. Sem o script, a página mostra o exemplo fixo. */
(() => {
  const box = document.querySelector('[data-calc]');
  if (!box) return;
  const input = box.querySelector('input');
  const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const draw = () => {
    const n = Math.min(50, Math.max(1, parseInt(input.value, 10) || 1));
    box.querySelector('[data-n]').textContent = n === 1 ? '1 barbeiro' : `${n} barbeiros`;
    document.querySelectorAll('[data-cents]').forEach((el) => {
      const c = Number(el.dataset.cents);
      el.textContent = el.dataset.per === '1' ? `${n === 1 ? 'Com 1 barbeiro' : `Com ${n} barbeiros`}: ${brl(c * n)} por mês` : `${brl(c)} por mês`;
    });
  };
  box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { input.value = String((parseInt(input.value, 10) || 1) + Number(b.dataset.step)); draw(); }));
  input.addEventListener('input', draw);
  box.hidden = false;
  document.querySelector('.cards-example')?.setAttribute('hidden', '');
  draw();
})();
