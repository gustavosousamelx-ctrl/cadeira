-- 021: até quando cada pessoa já viu os horários marcados pelo link (para o aviso de "horário novo" no painel)
alter table memberships add column seen_bookings_at timestamptz;
