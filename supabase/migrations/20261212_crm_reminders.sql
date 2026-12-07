-- CRM nazorati, 2-bosqich: majburiyat eslatmalari (docs/REJA-CRM-nazorat.md). SQL Editor orqali qo'llanadi.
-- Majburiyatlar bazada saqlanmaydi (lib/crm/obligations.ts lid holatidan hisoblaydi); bu jadval faqat
-- "qaysi eslatma yuborilgan" — har 5 daqiqalik tekshiruv bir eslatmani ikki marta yubormasin. Qo'shimcha (additive).
--
-- 1-QISM (hozir qo'llash mumkin): jadval va aloqa tarixidagi yangi hodisa turlari.
-- 2-QISM (DEPLOYDAN KEYIN, /api/crm/tick saytda paydo bo'lgach): pg_cron jadvali — fayl oxirida, izoh ichida.

begin;

create table if not exists public.crm_reminders (
  id bigserial primary key,
  lead_id uuid not null references public.leads(id) on delete cascade,
  kind text not null,                    -- first_contact | retry | decide | follow_up | write_order | reply
  due timestamptz not null,              -- majburiyat muddati (u o'zgarsa — yangi majburiyat, yangi eslatmalar)
  level smallint not null check (level in (1, 2)),  -- 1 — menejerga, 2 — menejer + adminlar
  recipient_id uuid references public.employees(id) on delete set null,  -- mas'ul (yuborilgan paytdagi)
  created_at timestamptz not null default now(),
  unique (lead_id, kind, due, level)
);
create index if not exists crm_reminders_recipient_idx on public.crm_reminders (recipient_id, created_at desc);
alter table public.crm_reminders enable row level security;
revoke all on public.crm_reminders from anon, authenticated;

-- Aloqa tarixi: eslatma (va keyingi bosqichlar uchun qoidabuzarlik, jarima) hodisalari
do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.lead_events'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%type%'
  loop
    execute format('alter table public.lead_events drop constraint %I', c);
  end loop;
end $$;
alter table public.lead_events add constraint lead_events_type_check check (type in (
  'created', 'repeat', 'call', 'note', 'stage', 'assign', 'order_link', 'won',
  'reminder', 'violation', 'penalty', 'penalty_cancel'));

commit;

select
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'crm_reminders') as jadval,
  (select pg_get_constraintdef(oid) from pg_constraint where conname = 'lead_events_type_check') as hodisa_turlari;

-- ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- 2-QISM — DEPLOYDAN KEYIN. Avval Vercel'da CRM_TICK_SECRET (egasi qo'yadi), so'ng shu kalit Supabase Vault'ga.
-- Har 5 daqiqada, faqat ish vaqtida: Du–Sh 09:00–19:59 Toshkent = 04:00–14:59 UTC.
--
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
-- select vault.create_secret('<CRM_TICK_SECRET qiymati>', 'crm_tick_secret');   -- qiymatni egasi o'zi yozadi
-- select cron.schedule('crm-tick', '*/5 4-14 * * 1-6', $$
--   select net.http_post(
--     url := 'https://www.bookfactory.uz/api/crm/tick',
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'crm_tick_secret')),
--     body := '{}'::jsonb,
--     timeout_milliseconds := 20000)
-- $$);
--
-- Tekshirish: select * from cron.job; select * from cron.job_run_details order by start_time desc limit 5;
--             select status_code, content from net._http_response order by created desc limit 5;
-- To'xtatish:  select cron.unschedule('crm-tick');
