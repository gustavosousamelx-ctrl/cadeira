-- 016: plano Solo para quem atende sozinho (pesquisa de 28/11/2026: 94% dos negócios de beleza abertos em 2025 são MEI).
-- Mesmo sistema do Essencial, limitado a 1 profissional. Vem antes dos outros na lista.
insert into plans (id, name, price_cents, trial_days, max_professionals, features, sort)
values ('solo', 'Solo', 2990, 14, 1, '["agenda","pagina_publica","servicos"]', 0)
on conflict (id) do nothing;
