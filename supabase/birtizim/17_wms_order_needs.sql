-- Ombor (WMS) 3-bosqich: buyurtmaga material band qilish va avtomatik sarf belgisi (2026-12-22, Trello «Ombor 3»).
-- Faqat QO'SHADI: bitta yangi jadval va wms_moves ga bitta ustun. Mavjud ma'lumot o'zgarmaydi.
--
-- Ikki qatlam:
--   • umumiy (hamma kompaniya): buyurtmaga kerakli material qo'lda yoziladi (wms_order_needs) — «band»;
--     band qoldig'i = kerak − shu buyurtmaga chiqarilgani; buyurtma tugasa / bekor bo'lsa band o'zi bo'shaydi;
--   • kitob hisoblagichi (qo'shimcha yoqilgan kompaniya): kerakli qog'oz buyurtmadagi bet va nusxadan hisoblanadi,
--     «Bajarildi» bosilganda sarf o'zi yoziladi — shu yozuvlar auto_key bilan belgilanadi (masalan 'book:pechat').

begin;

alter table public.wms_moves add column if not exists auto_key text;
create index if not exists wms_moves_order_idx on public.wms_moves (order_id) where order_id is not null;

create table if not exists public.wms_order_needs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  item_id uuid not null references public.wms_items(id) on delete restrict,
  qty numeric(14,3) not null check (qty > 0),
  note text not null default '',
  employee_id uuid references public.employees(id) on delete set null,
  employee_name text not null default '',
  created_at timestamptz not null default now(),
  unique (order_id, item_id)
);
create index if not exists wms_order_needs_company_idx on public.wms_order_needs (company_id, order_id);

alter table public.wms_order_needs enable row level security;
drop policy if exists tenant_all on public.wms_order_needs;
create policy tenant_all on public.wms_order_needs for all to tenant_server
  using (company_id = (select public.current_company_id())) with check (company_id = (select public.current_company_id()));

commit;

-- Tekshirish: select count(*) from public.wms_order_needs; select auto_key from public.wms_moves limit 1;
-- Qaytarish:  drop table public.wms_order_needs; alter table public.wms_moves drop column auto_key;
