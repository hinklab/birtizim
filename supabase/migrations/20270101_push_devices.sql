-- Telefonga push bildirishnoma (app, 2026-12-12). Kod: lib/push/send.ts, /api/push/register, /api/push/dispatch.
--
-- push_devices — xodimning telefon app'i (Android: FCM tokeni, iPhone: APNs tokeni). App har ochilganda yangilanadi;
-- tizimdan chiqilganda o'chiriladi. Bitta telefon — bitta qator (token noyob): boshqa xodim kirsa, qator unga o'tadi.
--
-- Trigger: user_notifications ga yangi bildirishnoma yozilganda, oluvchining telefoni bo'lsa — saytdagi
-- /api/push/dispatch çaqiriladi (pg_net, kalit — Vault `crm_tick_secret`, 20261214). Telefoni yo'q xodim uchun
-- hech narsa çaqirilmaydi. Bildirishnoma yozadigan kod (7 joy) o'zgarmaydi.

begin;

create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists push_devices_employee_idx on public.push_devices (employee_id);
create index if not exists push_devices_company_idx on public.push_devices (company_id);

-- Faqat server yozadi va o'qiydi. Brauzerga (authenticated) ruxsat yo'q.
alter table public.push_devices enable row level security;
drop policy if exists tenant_all on public.push_devices;
create policy tenant_all on public.push_devices for all to tenant_server
  using (company_id = (select public.current_company_id()))
  with check (company_id = (select public.current_company_id()));

create or replace function public.push_on_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.push_devices d where d.employee_id = new.recipient_id) then
    perform net.http_post(
      url := 'https://www.1tzm.com/api/push/dispatch',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'crm_tick_secret')),
      body := jsonb_build_object('id', new.id),
      timeout_milliseconds := 10000);
  end if;
  return new;
exception when others then
  -- Push ishlamasa ham bildirishnoma yozilaveradi
  raise warning 'push_on_notification: %', sqlerrm;
  return new;
end $$;

revoke all on function public.push_on_notification() from public, anon, authenticated;

drop trigger if exists user_notifications_push on public.user_notifications;
create trigger user_notifications_push
  after insert on public.user_notifications
  for each row execute function public.push_on_notification();

commit;

-- Tekshirish: select count(*) from public.push_devices;
--             select status_code, content from net._http_response order by created desc limit 5;
-- O'chirish:  drop trigger if exists user_notifications_push on public.user_notifications;
