-- Ombor (WMS) 1-bosqich: materiallar, kirim / chiqim jurnali va qoldiq (2026-12-22, egasi tasdiqlagan reja; Trello «Ombor 1»).
-- Faqat QO'SHADI — mavjud jadvallar o'zgarmaydi.
--
-- Qoida: qoldiq hech qayerda qo'lda saqlanmaydi. Har kirim, chiqim va tuzatish — wms_moves dagi alohida qator;
-- qoldiq shu qatorlar yig'indisi (wms_stock). Qator o'zgartirilmaydi va o'chirilmaydi: xato — teskari yozuv bilan tuzatiladi.

begin;

-- ── 1. Materiallar
create table if not exists public.wms_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  name text not null,
  category text not null default '',           -- toifa (Qog'oz, Muqova qog'ozi, Plyonka ...) — erkin matn
  unit text not null default 'dona',           -- hisob birligi: dona, list, kg, metr, litr, rulon
  pack_name text,                              -- o'ram nomi (pachka, quti) — kiritishda qulaylik uchun
  pack_size numeric(14,3) check (pack_size is null or pack_size > 0),  -- bitta o'ramda nechta birlik (pachkada 500 list)
  min_qty numeric(14,3) not null default 0 check (min_qty >= 0),       -- shundan kam qolsa — «kam qoldi»
  spec_key text,                               -- buyurtma formasidagi qiymat (masalan 'ilm_a4_80') — 3-bosqichda avto sarf uchun
  note text not null default '',
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz                      -- o'chirish = arxiv (tarix saqlanadi)
);
create unique index if not exists wms_items_name_uq on public.wms_items (company_id, lower(name)) where archived_at is null;
create index if not exists wms_items_company_idx on public.wms_items (company_id, category, name);

-- ── 2. Harakatlar jurnali
create table if not exists public.wms_moves (
  id bigint generated always as identity primary key,
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  item_id uuid not null references public.wms_items(id) on delete restrict,
  kind text not null check (kind in ('in', 'out', 'adjust')),          -- kirim / chiqim / tuzatish (sanash, xato)
  qty numeric(14,3) not null check (qty <> 0),                          -- ishorali: kirim +, chiqim −, tuzatish ±
  unit_price numeric(14,2) check (unit_price is null or unit_price >= 0), -- bir birlik narxi (kirimda)
  reason text not null default '',
  order_id uuid references public.orders(id) on delete set null,       -- qaysi buyurtmaga ketdi (ixtiyoriy)
  doc_id uuid not null default gen_random_uuid(),                       -- bitta oynada birga kiritilgan qatorlar
  reverses bigint references public.wms_moves(id) on delete restrict,   -- qaysi yozuvni bekor qiladi
  happened_on date not null default ((now() at time zone 'Asia/Tashkent')::date),
  employee_id uuid references public.employees(id) on delete set null,
  employee_name text not null default '',      -- shu paytdagi ism (xodim o'chirilsa ham tarixda qoladi)
  created_at timestamptz not null default now(),
  check ((kind = 'in' and qty > 0) or (kind = 'out' and qty < 0) or kind = 'adjust')
);
create index if not exists wms_moves_item_idx on public.wms_moves (item_id, created_at desc);
create index if not exists wms_moves_company_idx on public.wms_moves (company_id, created_at desc);
create unique index if not exists wms_moves_reverses_uq on public.wms_moves (reverses) where reverses is not null;

-- ── 3. Faqat server o'qiydi va yozadi (o'z kompaniyasi). Brauzerga to'g'ridan-to'g'ri ruxsat yo'q.
do $$
declare t text;
begin
  foreach t in array array['wms_items', 'wms_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_all on public.%I', t);
    execute format('create policy tenant_all on public.%I for all to tenant_server '
      || 'using (company_id = (select public.current_company_id())) with check (company_id = (select public.current_company_id()))', t);
  end loop;
end $$;

-- ── 4. Qoldiq: jurnal yig'indisi. security_invoker — yuqoridagi kompaniya qoidasi shu yerda ham ishlaydi.
create or replace view public.wms_stock with (security_invoker = true) as
select
  m.item_id,
  m.company_id,
  sum(m.qty) as qty,
  -- o'rtacha kirim narxi (narxi yozilgan kirimlar bo'yicha, miqdorga tortilgan)
  case when sum(m.qty) filter (where m.kind = 'in' and m.unit_price is not null) > 0
       then sum(m.qty * m.unit_price) filter (where m.kind = 'in' and m.unit_price is not null)
            / sum(m.qty) filter (where m.kind = 'in' and m.unit_price is not null)
  end as avg_price,
  max(m.created_at) as last_move_at
from public.wms_moves m
group by m.item_id, m.company_id;

revoke all on public.wms_stock from anon, authenticated;
grant select on public.wms_stock to tenant_server, service_role;

commit;

-- Tekshirish: select count(*) from public.wms_items; select * from public.wms_stock limit 5;
-- Qaytarish:  drop view public.wms_stock; drop table public.wms_moves, public.wms_items;
