-- Kompaniyalar, 3–4-bosqich (2026-12-08): ikkinchi kompaniya ochilishi uchun qolgan global cheklovlar va bosh admin.
--   1) Kompaniya ichida noyob: mijoz kodi, lavozim nomi, xodim logini; kompaniya sozlamalari (agency_settings) — har kompaniyaga.
--   2) Bosh admin (platforma egasi) — admin@birtizim.com: "Kompaniyalar" sahifasi faqat unga ko'rinadi (app_metadata.platform_admin).

begin;

drop index if exists public.clients_client_code_lower_key;
create unique index clients_client_code_lower_key on public.clients (company_id, lower(client_code))
  where client_code is not null and client_code <> '';

drop index if exists public.employee_positions_name_key;
create unique index employee_positions_name_key on public.employee_positions (company_id, lower(trim(name)));

drop index if exists public.employees_login_key;
create unique index employees_login_key on public.employees (company_id, lower(login)) where login is not null;

alter table public.agency_settings drop constraint if exists agency_settings_pkey;
alter table public.agency_settings add primary key (company_id, id);

commit;

do $$
begin
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"platform_admin": true}'::jsonb
   where email = 'admin@birtizim.com';
exception when insufficient_privilege then
  raise notice 'auth.users yangilanmadi (ruxsat yoq)';
end $$;

select (select count(*) from auth.users where raw_app_meta_data ->> 'platform_admin' = 'true') as bosh_admin,
       (select count(*) from pg_indexes where schemaname = 'public'
          and indexname in ('clients_client_code_lower_key', 'employee_positions_name_key', 'employees_login_key')
          and indexdef like '%company_id%') as kompaniya_ichida_noyob;
