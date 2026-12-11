-- birtizim: CRM nazorati uchun avtomatik vazifa (pg_cron → /api/crm/tick).
-- Har 5 daqiqada, kun bo'yi (har kompaniyaning ish vaqtini /api/crm/tick o'zi tekshiradi — Sozlamalar → CRM nazorati → Ish vaqti) — muddat eslatmalari, rahbarga ko'tarish, qoidabuzarliklar.
-- BookFactory migratsiyasidan (20261214) farqi: manzil — birtizim sayti. Sayt manzili o'zgarsa (o'z domen ulansa) —
-- shu faylda `url` ni almashtirib, qayta ishga tushiriladi.
-- Kalit: bazaning o'zi yaratadi va Vault'da saqlaydi — hech kim ko'rmaydi, qo'lda kiritilmaydi.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'crm_tick_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'crm_tick_secret', 'CRM nazorati: pg_cron → /api/crm/tick');
  end if;
end $$;

create or replace function public.crm_tick_secret_matches(p text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(p is not null and length(p) >= 20 and exists (
    select 1 from vault.decrypted_secrets where name = 'crm_tick_secret' and decrypted_secret = p), false)
$$;
revoke all on function public.crm_tick_secret_matches(text) from public, anon, authenticated;
grant execute on function public.crm_tick_secret_matches(text) to service_role;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'crm-tick') then
    perform cron.unschedule('crm-tick');
  end if;
end $$;

select cron.schedule('crm-tick', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://www.1tzm.com/api/crm/tick',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'crm_tick_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000)
$cron$);

select jobname, schedule, active,
  (select count(*) from vault.secrets where name = 'crm_tick_secret') as kalit
from cron.job where jobname = 'crm-tick';
