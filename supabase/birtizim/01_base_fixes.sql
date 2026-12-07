-- birtizim: boshlang'ich sxema (schema.sql) bilan migratsiyalar orasidagi bo'shliqlar.
-- BookFactory bazasiga bu narsalar qo'lda qo'shilgan edi va migratsiya fayllarida yo'q.
-- Tartib: schema.sql → shu fayl → migratsiyalar (supabase/birtizim/build.sh).

-- Xodim ↔ kirish hisobi (auth.users)
alter table public.employees add column if not exists auth_user_id uuid unique;

-- Mijoz kodi (#Ism0287)
alter table public.clients add column if not exists client_code text;
alter table public.clients enable row level security;
drop policy if exists "admin_all_clients" on public.clients;
create policy "admin_all_clients" on public.clients for all using (true) with check (true);

-- Sozlamalar (agency_settings_rls.sql)
alter table public.agency_settings enable row level security;
drop policy if exists "allow_read_agency_settings" on public.agency_settings;
create policy "allow_read_agency_settings" on public.agency_settings for select using (true);
drop policy if exists "allow_write_agency_settings" on public.agency_settings;
create policy "allow_write_agency_settings" on public.agency_settings for all using (true) with check (true);

-- Narxlar kalkulyatori (Sozlamalar → Narxlar)
create table if not exists public.price_settings (
  id uuid primary key default gen_random_uuid(),
  product text not null default 'kitob',
  tariff text not null default 'optimal',
  format text not null,
  price_per_page numeric(12,2) not null default 0,
  binding_fee numeric(12,2) not null default 0,
  updated_at timestamptz not null default now(),
  unique (product, tariff, format)
);

-- Eski ishlab chiqarish navbati (RLS migratsiyasi shu jadvalni kutadi)
create table if not exists public.production_queue (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete cascade,
  stage text,
  position int default 0,
  created_at timestamptz not null default now()
);

-- Eski bildirishnomalar sahifasi (/notifications)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid references public.employees(id) on delete cascade,
  type text not null default 'new_order',
  title text not null default '',
  message text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_employee_idx on public.notifications (employee_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists notifications_authenticated_all on public.notifications;
create policy notifications_authenticated_all on public.notifications for all to authenticated using (true) with check (true);
