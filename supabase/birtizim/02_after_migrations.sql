-- birtizim: migratsiyalardan keyingi qo'shimchalar.

-- O'tkazib yuborilgan cron migratsiyalarining cron'ga aloqasi yo'q qismlari
alter table public.manychat_contacts add column if not exists followup_at timestamptz;

-- /api/crm/tick kalit tekshiruvi (20261214): vault o'rniga oddiy — hozircha cron o'rnatilmagan, kalit yo'q
create or replace function public.crm_tick_secret_matches(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select false
$$;
revoke all on function public.crm_tick_secret_matches(text) from public, anon, authenticated;
grant execute on function public.crm_tick_secret_matches(text) to service_role;
