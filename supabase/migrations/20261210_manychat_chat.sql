-- CRM: Instagram yozishmasi ManyChat orqali (HOLAT.md 6.3, L23; egasi 2026-11-28).
-- ManyChat oqimi ("Instagram Default Reply") Worker o'rniga saytning /api/leads/manychat manziliga so'rov yuboradi;
-- sayt uni o'zgarishsiz Worker'ga uzatadi va mijoz xabari + bot javobini yozib boradi. Menejer CRM'dan yozsa —
-- ManyChat API orqali yuboriladi va bot shu mijozga vaqtincha javob bermaydi (bot_paused_until).
-- Qo'shimcha (additive). SQL Editor orqali qo'llanadi.

begin;

alter table public.leads add column if not exists manychat_contact_id text;
alter table public.leads add column if not exists bot_paused_until timestamptz;
create index if not exists leads_mc_contact_idx on public.leads (manychat_contact_id) where manychat_contact_id is not null;

-- ManyChat kontakti va uning to'liq suhbati (lid hali ochilmagan paytdagi xabarlar ham — keyin lidga ko'chiriladi)
create table if not exists public.manychat_contacts (
  contact_id text primary key,
  ig_username text,
  name text,
  lead_id uuid references public.leads(id) on delete set null,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists manychat_contacts_lead_idx on public.manychat_contacts (lead_id);
alter table public.manychat_contacts enable row level security;
revoke all on public.manychat_contacts from anon, authenticated;

-- Kontakt suhbatiga xabar qo'shish (atomik, oxirgi 300 tasi)
create or replace function public.append_mc_message(p_contact text, p_ig text, p_name text, p_msg jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.manychat_contacts (contact_id, ig_username, name, messages, updated_at)
  values (p_contact, p_ig, p_name, jsonb_build_array(p_msg), now())
  on conflict (contact_id) do update
  set ig_username = coalesce(excluded.ig_username, manychat_contacts.ig_username),
      name = coalesce(excluded.name, manychat_contacts.name),
      messages = (
        select coalesce(jsonb_agg(e order by ord), '[]'::jsonb)
        from (
          select e, ord
          from jsonb_array_elements(manychat_contacts.messages || jsonb_build_array(p_msg)) with ordinality as t(e, ord)
          order by ord desc
          limit 300
        ) s
      ),
      updated_at = now();
end;
$$;
revoke all on function public.append_mc_message(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.append_mc_message(text, text, text, jsonb) to service_role;

commit;

select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'leads' and column_name in ('manychat_contact_id', 'bot_paused_until')) as yangi_ustunlar,
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'manychat_contacts') as jadval,
  (select count(*) from pg_proc where proname = 'append_mc_message') as funksiya;
