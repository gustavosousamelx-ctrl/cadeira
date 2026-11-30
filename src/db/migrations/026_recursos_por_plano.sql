-- 026: cada plano com o que justifica o preço (e o sistema bloqueia o resto):
-- Básico: agenda, página, serviços, equipe, lembretes, clientes.
-- Intermediário: + caixa e comandas, comissões.  Completo: + financeiro do mês (relatórios), suporte prioritário.
update plans set features = '["agenda","pagina_publica","servicos","equipe","lembretes","clientes"]'::jsonb where id = 'essencial';
update plans set features = '["agenda","pagina_publica","servicos","equipe","lembretes","clientes","caixa","comissoes"]'::jsonb where id = 'profissional';
update plans set features = '["agenda","pagina_publica","servicos","equipe","lembretes","clientes","caixa","comissoes","relatorios","suporte_prioritario"]'::jsonb where id = 'gestao';
