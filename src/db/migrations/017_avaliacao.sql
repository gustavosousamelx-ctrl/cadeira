-- 017: link para o cliente avaliar o estabelecimento no Google (o pedido vai pelo WhatsApp da equipe, depois do atendimento)
alter table shops add column review_url text not null default '';
grant update (review_url) on shops to app_tenant;
