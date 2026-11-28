-- 018: logo e foto de capa da página pública. Ficam no próprio banco (são poucas e pequenas: até 200 KB e 600 KB),
-- então entram no backup junto com o resto e não dependem de disco ou serviço de arquivos.
create table shop_images (
  shop_id uuid not null references shops(id) on delete cascade,
  kind text not null check (kind in ('logo','cover')),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  bytes bytea not null check (octet_length(bytes) between 1 and 614400),
  updated_at timestamptz not null default now(),
  primary key (shop_id, kind)
);
grant select, insert, update, delete on shop_images to app_tenant;
alter table shop_images enable row level security;
create policy shop_images_tenant on shop_images using (shop_id = app_shop_id()) with check (shop_id = app_shop_id());
