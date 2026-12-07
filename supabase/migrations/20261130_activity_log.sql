-- Harakatlar tarixi (faqat admin ko'radi): kim, qachon (soniyasigacha), qaysi mijozning qaysi buyurtmasida nima qildi.
-- Bajarildi / Qaytarish / Muammo, bosqich o'zgarishi, Tayyor, bekor qilish, arxiv, brak, buyurtma va fayl amallari.
-- Yozish — faqat server (service role). O'qish — faqat admin (jonli yangilanish uchun RLS siyosati).
-- Ism, mijoz, kitob nomi yozilgan paytdagi holatda saqlanadi: buyurtma yoki xodim o'chirilsa ham tarix o'qiladi.

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid references public.employees(id) on delete set null,
  actor_name text,
  actor_role text,
  action text not null,
  order_id uuid references public.orders(id) on delete set null,
  order_number text,
  client_label text,
  book_name text,
  track text,
  from_stage text,
  to_stage text,
  details jsonb not null default '{}'::jsonb
);

create index if not exists activity_log_created_idx on public.activity_log (created_at desc);
create index if not exists activity_log_order_idx on public.activity_log (order_id, created_at desc);
create index if not exists activity_log_actor_idx on public.activity_log (actor_id, created_at desc);

alter table public.activity_log enable row level security;

-- Joriy foydalanuvchi faol adminmi (siyosat ichida employees RLS'iga bog'lanib qolmasligi uchun security definer)
create or replace function public.is_admin_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.employees e
    where e.auth_user_id = auth.uid() and lower(e.role) = 'admin' and coalesce(e.is_active, true)
  )
$$;

drop policy if exists activity_log_admin_read on public.activity_log;
create policy activity_log_admin_read on public.activity_log
  for select to authenticated using (public.is_admin_user());

-- Jonli yangilanish (Supabase Realtime)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'activity_log'
  ) then
    alter publication supabase_realtime add table public.activity_log;
  end if;
end $$;
