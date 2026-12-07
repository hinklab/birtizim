-- Moliya 2-bosqich (hisobçi uchun) — 2026-12-01. Faqat QO'SHADI.
-- O'qish va yozish faqat server (service role) orqali: RLS yoqilgan, policy yo'q — brauzer to'g'ridan-to'g'ri ko'rmaydi.

-- 1. Oyni qulflash: qulflangan oyning kassa yozuvlarini faqat admin o'zgartira oladi (tekshiruv — API'da)
create table if not exists public.finance_month_locks (
  month text primary key check (month ~ '^\d{4}-\d{2}$'),   -- 'YYYY-MM'
  locked_by uuid references public.employees(id) on delete set null,
  locked_at timestamptz not null default now()
);
alter table public.finance_month_locks enable row level security;

-- 2. Kunni yopish: kun oxiridagi naqd kassa sanog'i.
--    expected = oldingi sanoq + o'sha sanadan keyin shu kungacha naqd kirim − naqd chiqim (birinchi sanoqda null)
create table if not exists public.cash_day_closings (
  date date primary key,
  counted bigint not null check (counted >= 0),
  expected bigint,
  diff bigint,
  note text check (note is null or char_length(note) <= 500),
  closed_by uuid references public.employees(id) on delete set null,
  closed_at timestamptz not null default now()
);
alter table public.cash_day_closings enable row level security;

-- 3. Tarix: hisobçi moliya yozuvlarini ko'radi (Realtime yangilanishi ham shu policy orqali keladi).
--    Ro'yxatning o'zi server API orqali (kind=finance majburiy) — bu faqat jonli yangilanish uchun.
drop policy if exists activity_log_accountant_finance_read on public.activity_log;
create policy activity_log_accountant_finance_read on public.activity_log
  for select to authenticated using (
    (action like 'finance\_%' or action like 'debt\_%' or action = 'cash_close')
    and exists (
      select 1 from public.employees e
      where e.auth_user_id = auth.uid() and e.role = 'accountant' and e.is_active is not false
    )
  );
