-- 027: caixa completo.
-- 1) Movimentos da gaveta (só dinheiro físico): troco inicial, reforço, despesa paga da gaveta e sangria (retirada).
--    Dinheiro esperado = troco inicial + reforços + vendas e sinais em dinheiro − despesas − sangrias.
-- 2) Sinal: valor pago antes do atendimento, ligado ao horário. Entra no caixa do dia em que foi recebido
--    e é abatido do que falta receber na comanda (o faturamento e a comissão continuam sobre o valor cheio).
create table cash_moves (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('abertura','reforco','despesa','sangria')),
  amount_cents integer not null check (amount_cents > 0 and amount_cents <= 10000000),
  note text not null default '' check (length(note) <= 120),
  status text not null default 'ok' check (status in ('ok','void')),
  created_by uuid references users(id) on delete set null,
  request_key text check (request_key is null or length(request_key) between 8 and 80),
  request_hash text,
  created_at timestamptz not null default now()
);
create index cash_moves_day_idx on cash_moves(shop_id, day);
-- o mesmo formulário enviado duas vezes (dois toques, internet lenta) não lança duas vezes
create unique index cash_moves_request_key on cash_moves(created_by, request_key) where request_key is not null;

create table booking_deposits (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  booking_id uuid not null,
  method text not null check (method in ('pix','dinheiro','debito','credito','outro')),
  amount_cents integer not null check (amount_cents > 0 and amount_cents <= 10000000),
  paid_at timestamptz not null,
  -- void: anulado com o caixa do dia ainda aberto (some daquele dia).
  -- refunded: devolvido depois que o caixa do dia do sinal fechou; continua no dia em que entrou
  -- e sai no dia da devolução (refunded_at), pela mesma forma de pagamento.
  status text not null default 'paid' check (status in ('paid','void','refunded')),
  void_reason text,
  refunded_at timestamptz,
  request_key text check (request_key is null or length(request_key) between 8 and 80),
  request_hash text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (shop_id, booking_id) references bookings(shop_id, id) on delete cascade
);
create index booking_deposits_booking_idx on booking_deposits(booking_id);
create index booking_deposits_day_idx on booking_deposits(shop_id, paid_at);
create index booking_deposits_refund_idx on booking_deposits(shop_id, refunded_at) where refunded_at is not null;
create unique index booking_deposits_request_key on booking_deposits(created_by, request_key) where request_key is not null;

-- quanto do total da comanda já tinha sido pago como sinal (os pagamentos do dia somam total − sinal)
alter table sales add column deposit_cents integer not null default 0 check (deposit_cents >= 0);
alter table sales add constraint sales_deposit_le_total check (deposit_cents <= total_cents);

-- fechamento guarda o detalhe da gaveta para conferência depois
alter table cash_closings add column opening_cents integer not null default 0;
alter table cash_closings add column moves_in_cents integer not null default 0;
alter table cash_closings add column moves_out_cents integer not null default 0;

grant select, insert, update on cash_moves, booking_deposits to app_tenant;
do $$
declare t text;
begin
  foreach t in array array['cash_moves','booking_deposits'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I using (shop_id = app_shop_id()) with check (shop_id = app_shop_id())', t || '_tenant', t);
  end loop;
end $$;
