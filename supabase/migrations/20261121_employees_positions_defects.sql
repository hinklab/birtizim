-- Xodimlar bo'limi va braklar (Yaroqsiz) hisobi. Faqat QO'SHADI — mavjud ma'lumot o'zgarmaydi.
--  • employee_positions — lavozimlar ro'yxati (admin istalgancha qo'sha oladi), har birining tizimdagi ruxsati
--  • employees.position_id, employees.login — xodim lavozimi va kirish logini ("ali" → ali@bookfactory.uz)
--  • order_defects — brak yozuvlari: qaysi buyurtma, qaysi xodimga, nechta kitob
-- Yozish faqat server (service role) orqali; brauzer faqat o'qiydi.

-- 1. Lavozimlar
create table if not exists public.employee_positions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  access_role text not null default 'worker'
    check (access_role in ('admin', 'manager', 'sales', 'designer', 'printer', 'worker')),
  created_at timestamptz not null default now()
);
create unique index if not exists employee_positions_name_key on public.employee_positions (lower(trim(name)));

insert into public.employee_positions (name, access_role) values
  ('Asosçi', 'admin'),  -- 2026-11-20: avval "Direktor" edi, bazada ham "Asosçi" ga o'zgartirilgan
  ('Menejer', 'manager'),
  ('Sotuvçi', 'sales'),
  ('Dizayner', 'designer'),
  ('Peçatnik', 'printer'),
  ('Call center', 'worker'),  -- 2026-11-20: ichki qismi (o'z bo'limi) keyinroq
  ('Işçi xodim', 'worker')  -- 2026-11-21: bosmadan keyingi jarayon ishchisi
on conflict do nothing;

alter table public.employee_positions enable row level security;
drop policy if exists "employee_positions_read" on public.employee_positions;
create policy "employee_positions_read" on public.employee_positions for select to authenticated using (true);

-- 2. Xodim: lavozim va login
alter table public.employees add column if not exists position_id uuid references public.employee_positions(id) on delete set null;
alter table public.employees add column if not exists login text;
create unique index if not exists employees_login_key on public.employees (lower(login)) where login is not null;

-- "worker" (ishlab chiqarish ishchisi) roli ham ruxsat etilsin: role ustunidagi eski CHECK (bo'lsa) yangilanadi
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.employees'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.employees drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.employees add constraint employees_role_check
  check (role in ('admin', 'manager', 'sales', 'designer', 'printer', 'worker'));

-- 3. Braklar
create table if not exists public.order_defects (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  -- Buyurtma keyin o'chirilsa ham tarix qolsin
  order_number text,
  book_title text,
  note text,
  marked_by uuid references public.employees(id) on delete set null,
  marked_by_email text,
  created_at timestamptz not null default now()
);
create index if not exists order_defects_employee_idx on public.order_defects (employee_id, created_at desc);
create index if not exists order_defects_order_idx on public.order_defects (order_id);

alter table public.order_defects enable row level security;
drop policy if exists "order_defects_read" on public.order_defects;
create policy "order_defects_read" on public.order_defects for select to authenticated using (true);
