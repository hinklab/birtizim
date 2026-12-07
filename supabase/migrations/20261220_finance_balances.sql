-- Hisob qoldig'i (karta, naqd, dollar) — oy boshidagi qoldiq — 2026-12-01. Faqat QO'SHADI.
-- Bir qator = shu oy boshidagi qoldiq (qo'lda kiritiladi, masalan 2026-12: karta 22 475 005, naqd 0, $200).
-- Keyingi oylar boshidagi qoldiq kiritilmasa — avvalgi oy oxiridagi qoldiq (boshida + kirim − chiqim) o'tadi.
-- O'qish/yozish faqat server (service role) orqali, admin va hisobçi: RLS yoqilgan, policy yo'q.

create table if not exists public.finance_balances (
  month text primary key check (month ~ '^\d{4}-\d{2}$'),   -- 'YYYY-MM' — shu oy BOSHIDAGI qoldiq
  card bigint not null default 0,
  cash bigint not null default 0,
  usd numeric(14,2) not null default 0,
  note text check (note is null or char_length(note) <= 500),
  set_by uuid references public.employees(id) on delete set null,
  set_at timestamptz not null default now()
);
alter table public.finance_balances enable row level security;
