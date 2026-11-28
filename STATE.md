# Estado do Cadeira (atualizado em 28/11/2026)

## Onde está
- **Site:** https://cadeira.onrender.com (Render, plano grátis, serviço srv-dc4r6asipgvc738m6ph0). O auto-deploy não dispara: o dono faz Manual Deploy → Deploy latest commit.
- **Código:** github.com/gustavosousamelx-ctrl/cadeira, branch main. Rodar com `npm test` (102 testes).
- **Produto pronto:**
  - agenda online por link;
  - lembrete de WhatsApp com 1 toque;
  - cliente confirma, remarca ou cancela;
  - caixa, comanda e comissão;
  - clientes e exportação (LGPD);
  - equipe e papéis;
  - temas;
  - 6 nichos (barbearia, salão, unhas, estética, tatuagem, pet);
  - servidor que se mantém acordado sozinho (/saude a cada 10 min).
- **Cobrança:** é manual. O cliente chama no WhatsApp (88 98186-5896), paga por Pix, e o dono libera em /admin/barbearias → Estender (30 dias). Não há gateway ligado.

## Estágio do negócio
- **Nenhum cliente pagante ainda.** O gargalo é distribuição e venda, não produto.
- **Regra:** nada de função grande nova até ter 5 pagantes. Exceções: o que destrava a venda ou o uso.
- O plano de vendas, concorrentes e mensagens estão em docs/plano-de-vendas.md.

## Próximas ações
1. ~~Deploy~~ feito em 28/11 16:27 (16db17a): nichos, rosa e Pix no ar e testados no site.
2. ~~Acesso ao /admin~~ ok (28/11).
3. ~~Plano Solo R$ 29,90~~ no ar (28/11), junto com o guia "Divulgar seu link" e o pedido de avaliação no Google pelo WhatsApp.
4. Dono: visitar barbearias e salões de Groaíras e Sobral, configurar na hora e oferecer preço de fundador.
5. Depois de 5 pagantes: clube de assinatura v1 (sem gateway) e depois sinal por Pix.

## Pendências conhecidas
- Admin e comentários do código ainda dizem "barbearia".
- O rótulo do cadastro só muda com o nicho depois que a página recarrega.
- Lojas de teste "teste-claude-*" no banco de produção (podem ser apagadas).
- Confirmar onde está o Postgres (DATABASE_URL) e se é plano grátis com prazo de expiração.
