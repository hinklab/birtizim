-- Moliya: o'tkazma — naqd ↔ karta (2026-12-02, egasi). Pul kirmaydi ham, chiqmaydi ham, faqat joyi o'zgaradi:
-- karta va naqd qoldig'iga va naqd kassa sanog'iga ta'sir qiladi; kirim/chiqim, sof foyda, xarajatlar tarkibiga — yo'q.
-- O'qish va yozish faqat server (service role) orqali: RLS yoqilgan, policy yo'q.
create table if not exists public.finance_transfers (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  direction text not null check (direction in ('cash_to_card', 'card_to_cash')),
  amount bigint not null check (amount > 0),
  note text check (note is null or char_length(note) <= 500),
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists finance_transfers_date_idx on public.finance_transfers (date);
alter table public.finance_transfers enable row level security;
