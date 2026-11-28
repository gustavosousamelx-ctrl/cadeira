-- 015: nicho do estabelecimento (muda só o vocabulário e os serviços sugeridos). Quem já existe continua barbearia.
alter table shops add column niche text not null default 'barbearia'
  constraint shops_niche_check check (niche in ('barbearia', 'salao', 'unhas', 'estetica', 'tatuagem', 'pet'));
-- leitura já vem do "grant select on shops"; a troca pelo painel precisa do update da coluna
grant update (niche) on shops to app_tenant;
