-- Kompaniyalar, 2-bosqich (2026-12-08): ajratishni bazaning o'zi bajaradi.
--
-- Server endi bazaga "hamma narsaga ruxsat" (service_role) bilan emas, tenant_server roli bilan kiradi. Bu rol RLS'ga
-- bo'ysunadi: so'rov tokenidagi company_id ga tegishli qatorlarni ko'radi va yozadi, boshqa kompaniyanikini — yo'q.
-- Yangi qatorga company_id avtomatik qo'yiladi (default_company_id). Brauzer (authenticated) so'rovlariga ham
-- "faqat o'z kompaniyasi" cheklovi qo'shiladi (mavjud ruxsatlar ustidan, restrictive).
--
-- Tizim vazifalari (cron, webhook) hozircha service_role bilan ishlaydi va birtizim kompaniyasiga yozadi.
-- Noyob kalitlar (buyurtma raqami, sozlama, moliya oyi, KPI stavkasi ...) endi kompaniya ichida noyob.

begin;

-- ── 1. Kompaniya aniqlash
-- Tokendagi company_id (server tokeni) yoki foydalanuvchi app_metadata.company_id yoki xodim yozuvidan
create or replace function public.employee_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$ select e.company_id from public.employees e where e.auth_user_id = auth.uid() limit 1 $$;

create or replace function public.current_company_id()
returns uuid
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'company_id', '')::uuid,
    nullif(current_setting('request.jwt.claims', true)::jsonb -> 'app_metadata' ->> 'company_id', '')::uuid,
    public.employee_company_id()
  )
$$;

-- Yangi qatorning kompaniyasi: so'rovdagi kompaniya; aniqlanmasa (cron, webhook) — birtizim
create or replace function public.default_company_id()
returns uuid
language sql
stable
as $$ select coalesce(public.current_company_id(), '00000000-0000-4000-8000-000000000001'::uuid) $$;

-- ── 2. Server roli
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'tenant_server') then
    create role tenant_server nologin noinherit;
  end if;
end $$;
grant tenant_server to authenticator;
grant usage on schema public to tenant_server;
grant select, insert, update, delete on all tables in schema public to tenant_server;
grant usage, select on all sequences in schema public to tenant_server;
grant execute on all functions in schema public to tenant_server;
alter default privileges in schema public grant select, insert, update, delete on tables to tenant_server;
alter default privileges in schema public grant usage, select on sequences to tenant_server;
alter default privileges in schema public grant execute on functions to tenant_server;

-- ── 3. Ruxsatlar: har jadvalda tenant_server — faqat o'z kompaniyasi; brauzer — mavjud ruxsat + o'z kompaniyasi
alter table public.client_reminders enable row level security;
drop policy if exists client_reminders_rw on public.client_reminders;
create policy client_reminders_rw on public.client_reminders for all to authenticated using (true) with check (true);

do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'companies'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_all on public.%I', t);
    execute format('create policy tenant_all on public.%I for all to tenant_server '
      || 'using (company_id = (select public.current_company_id())) with check (company_id = (select public.current_company_id()))', t);
    execute format('drop policy if exists company_scope on public.%I', t);
    execute format('create policy company_scope on public.%I as restrictive for all to authenticated '
      || 'using (company_id = (select public.current_company_id())) with check (company_id = (select public.current_company_id()))', t);
  end loop;
end $$;

grant select on public.companies to tenant_server;
drop policy if exists companies_own on public.companies;
create policy companies_own on public.companies for select to tenant_server using (id = (select public.current_company_id()));

-- ── 4. Noyob kalitlar — kompaniya ichida
alter table public.orders drop constraint if exists orders_order_number_key;
alter table public.orders add constraint orders_company_order_number_key unique (company_id, order_number);

alter table public.crm_settings drop constraint crm_settings_pkey;
alter table public.crm_settings add primary key (company_id, key);

alter table public.cash_day_closings drop constraint cash_day_closings_pkey;
alter table public.cash_day_closings add primary key (company_id, date);

alter table public.finance_balances drop constraint finance_balances_pkey;
alter table public.finance_balances add primary key (company_id, month);

alter table public.finance_month_locks drop constraint finance_month_locks_pkey;
alter table public.finance_month_locks add primary key (company_id, month);

alter table public.kpi_rates drop constraint kpi_rates_pkey;
alter table public.kpi_rates add primary key (company_id, track);

alter table public.price_settings drop constraint if exists price_settings_product_tariff_format_key;
alter table public.price_settings add constraint price_settings_company_key unique (company_id, product, tariff, format);

alter table public.client_hashtag_aliases drop constraint if exists client_hashtag_aliases_hashtag_key;
alter table public.client_hashtag_aliases add constraint client_hashtag_aliases_company_key unique (company_id, hashtag);

alter table public.ticker_hidden drop constraint ticker_hidden_pkey;
alter table public.ticker_hidden add primary key (company_id, key);

-- Buyurtma raqami hisoblagichi — har kompaniyaga bitta qator
alter table public.order_counters add constraint order_counters_company_key unique (company_id);

commit;

-- ── 5. Mavjud foydalanuvchilarga kompaniya belgisi (keyingi tokenlarida bo'ladi). Ruxsat bo'lmasa — o'tkazib yuboriladi
do $$
begin
  update auth.users u
     set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('company_id', e.company_id::text)
    from public.employees e
   where e.auth_user_id = u.id;
exception when insufficient_privilege then
  raise notice 'auth.users yangilanmadi (ruxsat yoq) — foydalanuvchilar xodim yozuvi orqali aniqlanadi';
end $$;

select (select count(*) from pg_policies where schemaname = 'public' and policyname = 'tenant_all') as tenant_siyosatlari,
       (select count(*) from pg_policies where schemaname = 'public' and policyname = 'company_scope') as brauzer_cheklovlari,
       (select count(*) from auth.users where raw_app_meta_data ? 'company_id') as belgilangan_foydalanuvchilar,
       (select count(*) from pg_roles where rolname = 'tenant_server') as rol;
