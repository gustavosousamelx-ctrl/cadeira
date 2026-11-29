-- 019: foto de cada profissional, mostrada na página pública ("Com quem?") e no painel Equipe.
-- Fica no banco como o logo e a capa (até 150 KB cada), com RLS por estabelecimento.
create table professional_photos (
  professional_id uuid primary key references professionals(id) on delete cascade,
  shop_id uuid not null references shops(id) on delete cascade,
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  bytes bytea not null check (octet_length(bytes) between 1 and 153600),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on professional_photos to app_tenant;
alter table professional_photos enable row level security;
create policy professional_photos_tenant on professional_photos using (shop_id = app_shop_id()) with check (shop_id = app_shop_id());
