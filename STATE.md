# Estado do Cadeira (atualizado em 28/11/2026)

## Onde está
- **Site:** https://cadeira.onrender.com (Render, plano grátis, serviço srv-dc4r6asipgvc738m6ph0). O auto-deploy não dispara: o dono faz Manual Deploy → Deploy latest commit.
- **Código:** github.com/gustavosousamelx-ctrl/cadeira, branch main. Rodar com `npm test` (134 testes).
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

- **Banco:** Postgres no Neon (grátis, 1 GB, região Oregon, não expira) desde 29/11/2026. DATABASE_URL e DATABASE_SSL=1 estão no Render. O banco antigo cadeira-db do Render expira em 27/12/2026 e pode ser apagado. O aviso de 10 min usa /vivo, que não acorda o banco.

## Estágio do negócio
- **Nenhum cliente pagante ainda.** O gargalo é distribuição e venda, não produto.
- **Regra:** nada de função grande nova até ter 5 pagantes. Exceções: o que destrava a venda ou o uso.
- O plano de vendas, concorrentes e mensagens estão em docs/plano-de-vendas.md.

## Próximas ações
1. ~~Deploy~~ feito em 28/11 16:27 (16db17a): nichos, rosa e Pix no ar e testados no site.
2. ~~Acesso ao /admin~~ ok (28/11).
3. ~~Plano Solo R$ 29,90~~ no ar (28/11), junto com o guia "Divulgar seu link" e o pedido de avaliação no Google pelo WhatsApp.
4. ~~Deploy f12f739 e 71a677a~~ (28/11): logo, capa, topo novo e foto de cada profissional no ar. Demo da Ramiro/Torres Barbearia (prospect) em /b/teste1, com logo e fotos dos 3 barbeiros.
4b. ~~83f8ed1~~ (29/11): cartaz A4 com QR Code (Página pública → Divulgar) e admin dizendo "negócio". Deploy feito pelo botão Manual Deploy no painel do Render (o auto-deploy está "On Commit", mas não dispara).
4c. ~~52d1681~~ (29/11): serviço principal (só um corte por agendamento; adicionais somam). Cortes da Ramiro marcados.
4d. ~~12e3b45, cfdbd0e~~ (29/11): varredura completa (123 telas, 40 no celular com acessibilidade, 1.302 envios com dados errados em 93 formulários). Corrigido: cortes de negócio novo como principal e 4 telas que passavam da largura do celular.
4e. ~~59c4599~~ (29/11): Hoje mostra "Marcados pelo link" (48 h); agenda com término, origem e contagem por dia no celular. Conta do dono recriada no Neon (slug ramiro, com serviços, 3 barbeiros com foto, logo, tema Ofício azul); admin ok.
4f. ~~6502b3d, 396a033, eed2c23~~ (29/11): depois de marcar, botão "Guardar no meu WhatsApp"; "Seus horários" no topo da página pública (cookie por barbearia, sem conta). Página de teste renomeada para Torres Barbearia (/b/ramiro, na conta do dono). Próximo: conta própria da Torres (dono digita e-mail e senha provisória do barbeiro) e horário/endereço reais.
4g. (29/11) Admin cria senha nova; /saude sem banco e rotina de cobrança por uso (Neon dorme, abertura ~0,5 s); "Trocar minha senha" no painel; bolinha de horário novo no Hoje e na aba. Página de mensagens de prospecção (fora do repo) no formato do funil. Falta: domínio próprio + e-mail (Resend) para "esqueci a senha" e avisos.
5. Dono: visitar barbearias e salões de Groaíras e Sobral, configurar na hora e oferecer preço de fundador.
6. Depois de 5 pagantes: clube de assinatura v1 (sem gateway) e depois sinal por Pix.

## Pendências conhecidas
- Comentários do código ainda dizem "barbearia" (o admin já diz "negócio").
- O rótulo do cadastro só muda com o nicho depois que a página recarrega.
- Lojas de teste "teste-claude-*" no banco de produção (podem ser apagadas).
