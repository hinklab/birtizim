-- Kanban xabar paneli: qo'lda qo'shiladigan xabarlar (son + yozuv) va o'chirilgan avtomatik xabarlar.
-- Faqat server (service role) o'qiydi va yozadi: /api/ticker-messages.

-- 1) Qo'lda qo'shilgan xabarlar — o'chirilguncha aylanib turadi (admin, menejer, dizayner qo'shadi)
create table if not exists public.ticker_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  count integer check (count is null or (count >= 0 and count <= 99999)),
  text text not null check (char_length(btrim(text)) between 1 and 120),
  created_by uuid references public.employees(id) on delete set null
);
create index if not exists ticker_messages_created_idx on public.ticker_messages (created_at);

-- 2) O'chirilgan avtomatik xabarlar (masalan 'tomorrow' — 5 ta). Soni o'zgarsa xabar yana chiqadi.
create table if not exists public.ticker_hidden (
  key text primary key,
  count integer,
  hidden_at timestamptz not null default now(),
  hidden_by uuid references public.employees(id) on delete set null
);

-- RLS yoqilgan, siyosat yo'q: brauzerdan to'g'ridan-to'g'ri o'qib/yozib bo'lmaydi, faqat API orqali
alter table public.ticker_messages enable row level security;
alter table public.ticker_hidden enable row level security;
