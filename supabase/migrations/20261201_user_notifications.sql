-- Bildirishnomalar: buyurtma xodim o'zi bajaradigan ishga kelganda (dizayn, bosma, bosmadan keyingi ish, tayyor — menejer).
-- Server yozadi; har kim faqat o'zinikini o'qiydi (jonli — Supabase Realtime). Admin hisoblariga yozilmaydi.

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  recipient_id uuid not null references public.employees(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  kind text not null,
  track text,
  title text not null,
  body text,
  urgency text not null default 'normal',
  read_at timestamptz
);

create index if not exists user_notifications_recipient_idx on public.user_notifications (recipient_id, created_at desc);

alter table public.user_notifications enable row level security;

-- Joriy foydalanuvchining xodim id si (siyosat ichida employees RLS'iga bog'lanmasligi uchun security definer)
create or replace function public.current_employee_id() returns uuid
language sql stable security definer set search_path = public as $$
  select e.id from public.employees e where e.auth_user_id = auth.uid() limit 1
$$;

drop policy if exists user_notifications_own_read on public.user_notifications;
create policy user_notifications_own_read on public.user_notifications
  for select to authenticated using (recipient_id = public.current_employee_id());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_notifications'
  ) then
    alter publication supabase_realtime add table public.user_notifications;
  end if;
end $$;
