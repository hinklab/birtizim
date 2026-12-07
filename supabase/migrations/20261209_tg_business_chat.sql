-- CRM: Telegram Business orqali jonli yozishma (HOLAT.md 6.3, L23; egasi 2026-11-28: "Telegram Premium orqali").
-- Kompaniya akkauntiga (Telegram Premium → Telegram Business → Chatbotlar) @BFxabarchi_bot ulanadi.
-- Mijoz akkauntga yozsa — xabar lidning suhbatiga tushadi; menejer saytdan yozsa — bot akkaunt nomidan yuboradi.
-- Qo'shimcha (additive): eski ma'lumotga tegmaydi. SQL Editor orqali qo'llanadi.

begin;

-- Lidning Telegram chati va qaysi Business ulanish orqali yozilgani
alter table public.leads add column if not exists telegram_chat_id bigint;
alter table public.leads add column if not exists telegram_bc_id text;
create index if not exists leads_tg_chat_idx on public.leads (telegram_chat_id) where telegram_chat_id is not null;

-- Business ulanishlari (Telegram yuboradi: kim ulagan, yozishga ruxsat bormi). Faqat server o'qiydi/yozadi
create table if not exists public.tg_business_connections (
  id text primary key,                 -- business_connection_id
  user_id bigint not null,             -- akkaunt egasi (kompaniya akkaunti) — uning xabarlari "bizniki"
  user_chat_id bigint,
  username text,
  can_reply boolean not null default false,
  is_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.tg_business_connections enable row level security;
revoke all on public.tg_business_connections from anon, authenticated;

-- Suhbatga bitta xabar qo'shish — atomik (bir vaqtda ikki xabar kelsa ham biri yo'qolmaydi), oxirgi p_keep tasi qoladi.
-- p_msg->>'ext' (masalan "tg:<chat>:<message_id>") bo'lsa — o'sha xabar ikkinchi marta qo'shilmaydi
create or replace function public.append_lead_message(p_lead uuid, p_msg jsonb, p_keep int default 300)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows int;
begin
  update public.leads l
  set messages = (
        select coalesce(jsonb_agg(e order by ord), '[]'::jsonb)
        from (
          select e, ord
          from jsonb_array_elements(coalesce(l.messages, '[]'::jsonb) || jsonb_build_array(p_msg)) with ordinality as t(e, ord)
          order by ord desc
          limit p_keep
        ) s
      ),
      updated_at = now()
  where l.id = p_lead
    and (p_msg->>'ext' is null or not (coalesce(l.messages, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('ext', p_msg->>'ext'))));
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;
revoke all on function public.append_lead_message(uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public.append_lead_message(uuid, jsonb, int) to service_role;

commit;

select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'leads' and column_name in ('telegram_chat_id', 'telegram_bc_id')) as yangi_ustunlar,
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'tg_business_connections') as jadval,
  (select count(*) from pg_proc where proname = 'append_lead_message') as funksiya;
