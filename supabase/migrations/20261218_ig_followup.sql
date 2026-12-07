-- Instagram: jim qolgan mijozga bitta eslatma (L23, 2026-12-01). Kod: lib/crm/igFollowup.ts, /api/crm/ig-followup.
-- Mijoz raqam/Telegram qoldirmagan, oxirgi so'z botda, 1 soat javob yo'q → Worker /followup matn yozadi → ManyChat orqali yuboriladi.
-- Kalit — crm-tick'niki (Vault `crm_tick_secret`, 20261214). Qayta ishga tushirsa bo'ladi.

alter table public.manychat_contacts add column if not exists followup_at timestamptz;
comment on column public.manychat_contacts.followup_at is 'Oxirgi avtomatik eslatma (bot) vaqti; bitta jimlikka bitta eslatma';

-- Jadval: har 10 daqiqada, HAR KUNI 09:00–20:59 Toshkent (= 04:00–15:59 UTC). Instagram 24 soatlik oynasi — kod tekshiradi
do $$
begin
  if exists (select 1 from cron.job where jobname = 'ig-followup') then
    perform cron.unschedule('ig-followup');
  end if;
end $$;
select cron.schedule('ig-followup', '*/10 4-15 * * *', $cron$
  select net.http_post(
    url := 'https://www.bookfactory.uz/api/crm/ig-followup',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'crm_tick_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000)
$cron$);

select jobid, jobname, schedule, active from cron.job where jobname = 'ig-followup';

-- Tekshirish: select status_code, content from net._http_response order by created desc limit 5;
-- To'xtatish:  select cron.unschedule('ig-followup');
