-- Instagram: jim qolgan mijozga bitta eslatma — birtizim (www.1tzm.com) uchun. Kod: lib/crm/igFollowup.ts, /api/crm/ig-followup.
-- Sayt `crm_manychat` qo'shimchasi yoqilgan va AI boti ulangan har kompaniyani o'zi aylanib chiqadi.
-- Kalit — crm-tick'niki (Vault `crm_tick_secret`, 03_crm_tick_cron.sql). Qayta ishga tushirsa bo'ladi.
-- DIQQAT: shu kompaniyaning eski saytidagi `ig-followup` o'chirilgandan keyin qo'yiladi (aks holda mijozga ikki marta yoziladi).

alter table public.manychat_contacts add column if not exists followup_at timestamptz;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'ig-followup') then
    perform cron.unschedule('ig-followup');
  end if;
end $$;

-- Har 10 daqiqada, har kuni 09:00–20:59 Toshkent (= 04:00–15:59 UTC)
select cron.schedule('ig-followup', '*/10 4-15 * * *', $cron$
  select net.http_post(
    url := 'https://www.1tzm.com/api/crm/ig-followup',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'crm_tick_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000)
$cron$);

select jobid, jobname, schedule, active from cron.job where jobname in ('crm-tick', 'ig-followup');

-- Tekshirish: select status_code, content from net._http_response order by created desc limit 5;
-- To'xtatish:  select cron.unschedule('ig-followup');
