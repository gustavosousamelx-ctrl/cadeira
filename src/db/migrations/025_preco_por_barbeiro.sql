-- 025: planos cobrados por barbeiro ativo (como o mercado da região), um pouco abaixo do concorrente local.
-- Básico R$ 44,90 · Intermediário R$ 54,90 · Completo R$ 84,90, por barbeiro/mês, sem limite de barbeiros.
-- O plano Solo sai da vitrine (um barbeiro sozinho paga o Básico). Assinaturas já contratadas mantêm o preço.
alter table plans add column per_professional boolean not null default false;
update plans set name = 'Básico', price_cents = 4490, max_professionals = null, per_professional = true, sort = 1,
  features = features - 'comissoes' where id = 'essencial';
update plans set name = 'Intermediário', price_cents = 5490, max_professionals = null, per_professional = true, sort = 2,
  features = (features - 'comissoes') || '["comissoes"]'::jsonb where id = 'profissional';
update plans set name = 'Completo', price_cents = 8490, max_professionals = null, per_professional = true, sort = 3,
  features = (features - 'comissoes') || '["comissoes"]'::jsonb where id = 'gestao';
update plans set active = false where id = 'solo';
