-- CRM nazorati: pg_cron → https://www.bookfactory.uz/api/crm/tick (20261212 ning 2-qismi o'rniga).
-- Kalitni BAZANING O'ZI yaratadi (Vault, `crm_tick_secret`) — uni hech kim ko'rmaydi va qo'lda kiritmaydi.
-- pg_cron uni Authorization sarlavhasida yuboradi; sayt `crm_tick_secret_matches()` orqali tekshiradi (faqat service_role).
-- Qayta ishga tushirsa bo'ladi (idempotent): kalit va jadval mavjud bo'lsa — qayta yaratilmaydi.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Kalit (bor bo'lsa — tegilmaydi)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'crm_tick_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'crm_tick_secret', 'CRM nazorati: pg_cron → /api/crm/tick');
  end if;
end $$;

-- Sayt tekshiradi: kelgan kalit Vault'dagisi bilan bir xilmi (qiymatni qaytarmaydi)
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

-- Jadval: har 5 daqiqada, Du–Sh 09:00–19:59 Toshkent (= 04:00–14:59 UTC)
do $$
begin
  if exists (select 1 from cron.job where jobname = 'crm-tick') then
    perform cron.unschedule('crm-tick');
  end if;
end $$;
select cron.schedule('crm-tick', '*/5 4-14 * * 1-6', $cron$
  select net.http_post(
    url := 'https://www.bookfactory.uz/api/crm/tick',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'crm_tick_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000)
$cron$);

select jobid, jobname, schedule, active,
  (select count(*) from vault.secrets where name = 'crm_tick_secret') as kalit
from cron.job where jobname = 'crm-tick';

-- Tekshirish: select * from cron.job_run_details order by start_time desc limit 5;
--             select status_code, content from net._http_response order by created desc limit 5;
-- To'xtatish:  select cron.unschedule('crm-tick');
