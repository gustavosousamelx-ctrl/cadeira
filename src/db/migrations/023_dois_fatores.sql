-- 023: verificação em 2 etapas (código de 6 dígitos de app autenticador) para o administrador da plataforma
alter table users add column totp_secret text;
alter table users add column totp_enabled_at timestamptz;
alter table users add column totp_last_step bigint;
alter table users add column totp_recovery jsonb not null default '[]';
alter table sessions add column mfa_at timestamptz;
