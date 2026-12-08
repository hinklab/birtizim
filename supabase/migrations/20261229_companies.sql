-- Kompaniyalar (2026-12-08, 1-bosqich): bitta bazada bir nechta kompaniya.
-- Faqat QO'SHADI, hech narsani o'zgartirmaydi va o'chirmaydi:
--   1) companies jadvali va birinchi kompaniya — "birtizim" (hozirgi barcha ma'lumot shuniki);
--   2) public sxemadagi har bir jadvalga company_id ustuni (bo'sh qolmaydi — standart qiymat bilan to'ladi) va indeks.
-- Sayt avvalgidek ishlaydi: kod hali company_id ni bilmaydi, yangi yozuvlar standart qiymat bilan birtizim'ga tushadi.
-- 2-bosqichda: default_company_id() so'rovdagi kompaniyani qaytaradi, ajratish (RLS) yoqiladi, noyob kalitlar
-- (buyurtma raqami, sozlama kaliti ...) kompaniya ichida noyob bo'ladi.

begin;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  -- Kirish kodi: kirish sahifasida yoziladi (masalan "bookfactory")
  slug text not null unique check (slug ~ '^[a-z][a-z0-9-]{1,30}$'),
  name text not null check (char_length(name) between 1 and 100),
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at timestamptz not null default now()
);
alter table public.companies enable row level security;
revoke all on public.companies from anon, authenticated;

insert into public.companies (id, slug, name)
values ('00000000-0000-4000-8000-000000000001', 'birtizim', 'birtizim')
on conflict (id) do nothing;

-- Yangi yozuvning kompaniyasi. Hozircha doim birtizim; 2-bosqichda so'rov qaysi kompaniyadan kelganiga qaraydi
create or replace function public.default_company_id()
returns uuid
language sql
stable
as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;

do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'companies'
    order by c.relname
  loop
    execute format(
      'alter table public.%I add column if not exists company_id uuid not null default public.default_company_id() references public.companies(id)', t);
    execute format('create index if not exists %I on public.%I (company_id)', t || '_company_idx', t);
  end loop;
end $$;

commit;

select (select count(*) from public.companies) as kompaniyalar,
       (select count(*) from information_schema.columns where table_schema = 'public' and column_name = 'company_id') as company_id_ustunlari,
       (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'companies') as jadvallar;
