# Auditoria de produção (29/11/2026)

**Versão candidata:** branch `claude/auditoria-producao`, commit `0a70f26`.

- **Base:** a `main` (`ef0ed62`), com a revisão do Codex (`988fb89`) e as correções abaixo.
- **Situação:** nada foi publicado. O site continua em `ef0ed62` até o dono autorizar.

## Achados da auditoria externa

| # | Achado | Confirmado? | Gravidade | Correção | Regressão |
|---|---|---|---|---|---|
| 1 | Benefícios dos planos divergentes | Sim. Os planos pagos listavam Fidelidade, Relatórios avançados e Permissões avançadas, que não existem ("em breve"). | P1 (comercial e consumidor) | A migração 024 retira essas funções dos planos. Nenhuma função do sistema dependia delas. | `test/promessas.test.ts` confere os planos no banco e confirma que `/` e `/planos` não têm "em breve". |
| 2 | Processamento do pagamento pouco claro | Sim. Os termos e a privacidade diziam "intermediador de pagamentos", mas hoje o pagamento é Pix manual pelo WhatsApp. | P1 | Termos §3 e §4 e privacidade §4 e §6 reescritos conforme a operação real. | O teste exige "paga por Pix" e proíbe o texto antigo. |
| 3 | Promessa "Cancela no painel" | Sim. Ela não combina com a cobrança manual. | P2 | O texto passou a dizer "Sem fidelidade: sem multa, acesso até o fim do período pago". | Revisão manual. |
| 4 | Retenção pouco específica | Sim. O texto falava em "prazo exigido em lei". | P2 | Prazos concretos: conta ativa; até 12 meses após encerrar; registros de acesso por 6 meses (Marco Civil, art. 15); pagamentos pelo prazo fiscal. | O teste exige "6 meses" e "12 meses". |
| 5 | Termos e privacidade preliminares | Parcial. Os textos são coerentes, mas não foram revisados por advogado. | P2 | Correções acima. | Revisão jurídica pendente. |
| 6 | Contatos pessoais em uso comercial | Sim. O WhatsApp de suporte e o e-mail são do dono (variáveis `SUPPORT_WHATSAPP` e `SUPPORT_EMAIL` no Render). | P3 | Nenhuma: é uma decisão do dono. | — |
| 7 | Sem domínio próprio | Sim. O site usa `cadeira.onrender.com`. | P2 (confiança e e-mail) | Nenhuma: depende de compra. | — |

## Outros pontos tratados

- **Checagem automática antes de publicar:** o GitHub Actions `verificar` roda em todo envio. Ele faz a compilação, os 146 testes, o `npm audit` (alto e crítico) e uma busca por credenciais. A primeira execução, na branch, passou.
- **Revisão do Codex conferida:**
  - O admin deixou de ser dado automaticamente por `ADMIN_EMAIL`. A conta do dono já é admin e continua.
  - Cancelar, confirmar e remarcar agora travam a reserva na mesma transação.
  - Os logs não levam mais dados de clientes.
  - Imagens em WebP.
  - Com isso, são 144 testes passando.
- **Limites de plano no servidor:** o limite de profissionais é conferido no servidor, no admin e nos testes. O caixa, por plano, é conferido em `sales.ts`.
- **Reservas:** a restrição no banco impede dois horários sobrepostos. Os testes de concorrência passaram, inclusive em Postgres real (Codex).

## Pendências (não feitas, ou que dependem do dono)

1. **Homologação separada.** Hoje existe só produção. O mínimo seria um segundo serviço grátis no Render, com uma branch "homolog" no Neon.
2. **Backup testado.** O Neon grátis permite voltar no tempo só 6 horas. Falta uma exportação periódica, por exemplo um `pg_dump` agendado, e um teste de restauração.
3. **Monitoramento e alertas.** Falta, por exemplo, o UptimeRobot (grátis) checando `/saude/banco` a cada 5 minutos, com aviso no e-mail ou no WhatsApp.
4. **Domínio próprio, e-mail de envio (Resend) e e-mail ou WhatsApp comercial.**
5. **Revisão jurídica** dos termos e da privacidade.
6. **Auditoria das variáveis no painel do Render.** Hoje existem `ADMIN_EMAIL`, `APP_SECRET`, `COMPANY_*`, `DATABASE_*`, `DEMO*`, `PUBLIC_HOST`, `SUPPORT_*` e `TRUST_PROXY`. Os valores não foram vistos. `ADMIN_EMAIL` deixa de ter efeito com a versão nova e pode ser apagado.
7. **WCAG 2.2 AA completo.** Até agora só houve checagem automática (axe) e nenhum teste com leitor de tela.
8. **Teste de carga, Pix real e entrega de e-mail.** Não foram validados.

## Risco residual

Testes aprovados não provam que não existam falhas. A configuração real do Render e do Neon, os backups e a operação comercial seguem sem validação independente.
