-- CRM: Telegram Business yozishmalari lid OCHMAYDI (egasi 2026-11-28: "faqat Instagram'dan yozganlar lid bo'ladi,
-- Telegram — shu lidning Telegram'dagi chatini ko'rish uchun"). Har Telegram chat shu jadvalda saqlanadi; lidda shu
-- Telegram username bo'lsa — chat lidga bog'lanadi (keyin kiritilsa ham, eski xabarlari bilan). Qo'shimcha (additive).

begin;

create table if not exists public.tg_business_chats (
  chat_id bigint primary key,
  username text,
  name text,
  bc_id text,                          -- business_connection_id (saytdan javob yozish uchun)
  lead_id uuid references public.leads(id) on delete set null,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists tg_business_chats_username_idx on public.tg_business_chats (lower(username));
alter table public.tg_business_chats enable row level security;
revoke all on public.tg_business_chats from anon, authenticated;

-- Chatga xabar qo'shish (atomik, takrorsiz — ext bo'yicha, oxirgi 300 tasi)
create or replace function public.append_tg_message(p_chat bigint, p_username text, p_name text, p_bc text, p_msg jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.tg_business_chats (chat_id, username, name, bc_id, messages, updated_at)
  values (p_chat, p_username, p_name, p_bc, jsonb_build_array(p_msg), now())
  on conflict (chat_id) do update
  set username = coalesce(excluded.username, tg_business_chats.username),
      name = coalesce(excluded.name, tg_business_chats.name),
      bc_id = coalesce(excluded.bc_id, tg_business_chats.bc_id),
      messages = case
        when p_msg->>'ext' is not null and tg_business_chats.messages @> jsonb_build_array(jsonb_build_object('ext', p_msg->>'ext'))
          then tg_business_chats.messages
        else (
          select coalesce(jsonb_agg(e order by ord), '[]'::jsonb)
          from (
            select e, ord
            from jsonb_array_elements(tg_business_chats.messages || jsonb_build_array(p_msg)) with ordinality as t(e, ord)
            order by ord desc
            limit 300
          ) s
        ) end,
      updated_at = now();
end;
$$;
revoke all on function public.append_tg_message(bigint, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.append_tg_message(bigint, text, text, text, jsonb) to service_role;

commit;

select
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'tg_business_chats') as jadval,
  (select count(*) from pg_proc where proname = 'append_tg_message') as funksiya;
