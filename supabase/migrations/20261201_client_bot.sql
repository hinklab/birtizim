-- Mijozlar uchun Telegram bot (@BFxabarchi_bot): mijoz telefon raqamini yuboradi → bazadagi mijoz(lar)ga bog'lanadi,
-- o'z buyurtmalari qaysi jarayonda ekanini ko'radi va har bir o'zgarişda xabar oladi.
-- Yozish/o'qish — faqat server (service role). RLS yoqilgan, siyosat yo'q → brauzerdan kirib bo'lmaydi.

-- Telegram chat ↔ mijoz. Bitta raqam bir nechta mijoz yozuviga to'g'ri kelsa — hammasiga bog'lanadi.
create table if not exists public.client_bot_links (
  chat_id bigint not null,
  client_id uuid not null references public.clients(id) on delete cascade,
  tg_user_id bigint,
  tg_username text,
  tg_name text,
  phone text,
  created_at timestamptz not null default now(),
  primary key (chat_id, client_id)
);
create index if not exists client_bot_links_client_idx on public.client_bot_links (client_id);
alter table public.client_bot_links enable row level security;

-- Mijozga oxirgi marta qaysi holat yuborilgani (bir xil holat qayta yuborilmasin)
create table if not exists public.client_bot_order_state (
  order_id uuid primary key references public.orders(id) on delete cascade,
  status_key text not null,
  updated_at timestamptz not null default now()
);
alter table public.client_bot_order_state enable row level security;
