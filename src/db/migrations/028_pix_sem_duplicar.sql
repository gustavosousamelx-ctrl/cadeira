-- 028: o mesmo registro de Pix enviado duas vezes (dois toques, voltar e reenviar) não libera dois meses.
alter table saas_payments add column request_key text check (request_key is null or length(request_key) between 8 and 80);
create unique index saas_payments_request_key on saas_payments(shop_id, request_key) where request_key is not null;

-- impressão do formulário da comanda: o mesmo envio repetido confirma; um formulário antigo com outros dados é recusado
alter table sales add column request_hash text;
