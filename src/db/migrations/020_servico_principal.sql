-- 020: serviço "principal" (como os cortes): o cliente escolhe só um por agendamento; os outros (barba, sobrancelha) somam.
alter table services add column main boolean not null default false;
-- nos serviços sugeridos, quem tem "corte" no nome já nasce principal
update services set main = true where lower(name) like '%corte%';
