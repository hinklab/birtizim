-- CRM nazorati, 3-bosqich: qoidabuzarlik va kunlik jarima, sozlamalar, ta'til (docs/REJA-CRM-nazorat.md).
-- Qo'shimcha (additive). SQL Editor orqali qo'llanadi. Yozish — faqat server (service_role); brauzer faqat o'qiydi.

begin;

-- Sozlamalar (kalit → JSON). 'penalties': sinov rejimi, summalar, chegaralar
create table if not exists public.crm_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.employees(id) on delete set null
);
insert into public.crm_settings (key, value) values ('penalties', jsonb_build_object(
  'test_mode', true,              -- sinov: yoziladi, lekin ushlanmaydi (summa ko'rsatiladi, "sinov" belgisi bilan)
  'notify_manager', true,         -- menejerga bildirishnoma
  'amounts', jsonb_build_object(  -- so'm, bir kun uchun (taklif — egasi belgilaydi)
    'first_contact', 20000, 'retry', 10000, 'decide', 10000,
    'follow_up', 20000, 'write_order', 20000, 'reply', 10000),
  'max_days', 5,                  -- bitta majburiyat bo'yicha ko'pi bilan necha kun
  'daily_cap', 100000,            -- bir menejerga bir kunda ko'pi bilan
  'monthly_cap', 500000           -- bir oyda ko'pi bilan
)) on conflict (key) do nothing;
alter table public.crm_settings enable row level security;
revoke all on public.crm_settings from anon, authenticated;

-- Jarimalar: har qator — bitta majburiyat bo'yicha bitta kun
create table if not exists public.crm_penalties (
  id bigserial primary key,
  lead_id uuid references public.leads(id) on delete set null,   -- lid o'chsa ham jarima yozuvi qoladi
  employee_id uuid not null references public.employees(id) on delete cascade,
  kind text not null,                  -- first_contact | retry | decide | follow_up | write_order | reply
  label text,                          -- "Aloqa va natija" (o'sha paytdagi)
  lead_title text,                     -- telefon yoki @username (lid o'chsa ham ko'rinsin)
  due timestamptz not null,            -- majburiyat muddati
  day date not null,                   -- jarima kuni (Toshkent)
  day_no smallint not null default 1,  -- shu majburiyat bo'yicha nechanchi kun
  amount integer not null default 0,   -- so'm
  test boolean not null default true,  -- sinov rejimida yozilgan
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason text,
  cancelled_by uuid references public.employees(id) on delete set null,
  cancelled_at timestamptz,
  appeal text,                         -- menejer e'tirozi
  created_at timestamptz not null default now(),
  unique (lead_id, kind, due, day)
);
create index if not exists crm_penalties_emp_day_idx on public.crm_penalties (employee_id, day desc);
alter table public.crm_penalties enable row level security;
revoke all on public.crm_penalties from anon;
drop policy if exists crm_penalties_read on public.crm_penalties;
create policy crm_penalties_read on public.crm_penalties for select to authenticated
  using (is_admin_user() or employee_id = current_employee_id());
grant select on public.crm_penalties to authenticated;

-- Xodim ishda emas (ta'til, kasal, dam): lid taqsimlanmaydi, eslatma adminga, jarima yozilmaydi
create table if not exists public.employee_days_off (
  id bigserial primary key,
  employee_id uuid not null references public.employees(id) on delete cascade,
  from_date date not null,
  to_date date not null,
  note text,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create index if not exists employee_days_off_emp_idx on public.employee_days_off (employee_id, to_date desc);
alter table public.employee_days_off enable row level security;
revoke all on public.employee_days_off from anon;
drop policy if exists employee_days_off_read on public.employee_days_off;
create policy employee_days_off_read on public.employee_days_off for select to authenticated using (true);
grant select on public.employee_days_off to authenticated;

commit;

select
  (select count(*) from pg_tables where schemaname = 'public' and tablename in ('crm_settings', 'crm_penalties', 'employee_days_off')) as jadvallar,
  (select value->>'test_mode' from public.crm_settings where key = 'penalties') as sinov_rejimi;
