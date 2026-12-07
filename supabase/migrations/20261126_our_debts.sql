-- Qarzlarimiz: korxonaning boshqalarga qarzi (yetkazib beruvchi nasiyasi, qarzga olingan pul va h.k.).
-- Faqat QO'SHADI: 2 ta jadval. Mavjud ma'lumot o'zgarmaydi.
--  • our_debts          — qarz: kimga, summa, sana, qaytarish muddati, izoh
--  • our_debt_payments  — qaytarilgan to'lovlar; har biri kassada chiqim bo'lib yoziladi (expense_id)
-- Faqat server (service role) orqali ishlatiladi — RLS yoqilgan, siyosat yo'q (brauzer to'g'ridan-to'g'ri o'qiy olmaydi).

create table if not exists public.our_debts (
  id uuid primary key default gen_random_uuid(),
  creditor text not null,
  amount numeric(14,2) not null check (amount > 0),
  date date not null default current_date,
  due_date date,
  note text,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.our_debt_payments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.our_debts(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  date date not null default current_date,
  method text not null default 'cash' check (method in ('cash', 'card')),
  expense_id uuid references public.expenses(id) on delete set null,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists our_debt_payments_debt_idx on public.our_debt_payments (debt_id);

alter table public.our_debts enable row level security;
alter table public.our_debt_payments enable row level security;
