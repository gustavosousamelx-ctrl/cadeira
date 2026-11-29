-- 022: negócios que ainda não têm nenhum serviço principal (ex.: a demonstração criada antes da regra)
-- ganham como principal os cortes: "corte", "degradê", "navalhado". Quem já marcou algum não é mexido.
update services s set main = true
where lower(s.name) ~ '(corte|degrad|navalhad)'
  and not exists (select 1 from services x where x.shop_id = s.shop_id and x.main);
