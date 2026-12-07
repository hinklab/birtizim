-- CRM nazorati, 5-bosqich: xodimning Telegram'i (@BFxabarchi_bot) — CRM eslatmalari, jarimalar va yangi lidlar telefonga ham boradi.
-- Ulash: saytda "Telegram'ni ulash" → bir martalik kod (30 daqiqa) → t.me/<bot>?start=emp_<kod> → bot chat_id ni yozadi.
-- Faqat server o'qiydi/yozadi. Qo'shimcha (additive). SQL Editor orqali qo'llanadi.

begin;

create table if not exists public.employee_telegram (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  chat_id bigint,                      -- ulangan Telegram chat (null — hali ulanmagan)
  tg_username text,
  tg_name text,
  linked_at timestamptz,
  link_code text unique,               -- bir martalik ulash kodi
  code_expires timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists employee_telegram_chat_idx on public.employee_telegram (chat_id) where chat_id is not null;
alter table public.employee_telegram enable row level security;
revoke all on public.employee_telegram from anon, authenticated;

commit;

select count(*) as jadval from pg_tables where schemaname = 'public' and tablename = 'employee_telegram';
