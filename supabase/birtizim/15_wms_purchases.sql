-- Ombor (WMS) 2-bosqich: yetkazib beruvchilar va xarid (2026-12-22, egasi tasdiqlagan reja; Trello «Ombor 2»).
-- Faqat QO'SHADI — mavjud jadvallar o'zgarmaydi.
--
-- Xarid = ombor kirimi (wms_moves, doc_id) + pul. Pul ikki marta kiritilmaydi:
--   • to'langan qismi Moliya kassasiga «Material» xarajati bo'lib yoziladi (expenses, expense_id);
--   • qarzga qolgan qismi Moliya → «Qarzlarimiz»ga tushadi (our_debts, debt_id) va o'sha yerdan to'lanadi.

begin;

create table if not exists public.wms_suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  name text not null,
  phone text not null default '',
  note text not null default '',
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz                      -- o'chirish = arxiv (xaridlar tarixi saqlanadi)
);
create unique index if not exists wms_suppliers_name_uq on public.wms_suppliers (company_id, lower(name)) where archived_at is null;

create table if not exists public.wms_purchases (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  supplier_id uuid not null references public.wms_suppliers(id) on delete restrict,
  doc_id uuid not null unique,                 -- shu xaridning ombor kirimlari (wms_moves.doc_id)
  happened_on date not null default ((now() at time zone 'Asia/Tashkent')::date),
  total numeric(14,2) not null check (total > 0),              -- jami summa
  paid numeric(14,2) not null default 0 check (paid >= 0),     -- xarid paytida to'langan
  method text check (method in ('cash', 'card')),              -- to'lov turi (paid > 0 bo'lsa)
  note text not null default '',
  expense_id uuid references public.expenses(id) on delete set null,   -- kassadagi xarajat yozuvi
  debt_id uuid references public.our_debts(id) on delete set null,     -- «Qarzlarimiz»dagi yozuv (qarzga qolgan qism)
  employee_id uuid references public.employees(id) on delete set null,
  employee_name text not null default '',
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,                    -- bekor qilingan (yozuv o'chirilmaydi)
  check (paid <= total)
);
create index if not exists wms_purchases_company_idx on public.wms_purchases (company_id, happened_on desc);
create index if not exists wms_purchases_supplier_idx on public.wms_purchases (supplier_id, happened_on desc);

do $$
declare t text;
begin
  foreach t in array array['wms_suppliers', 'wms_purchases'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_all on public.%I', t);
    execute format('create policy tenant_all on public.%I for all to tenant_server '
      || 'using (company_id = (select public.current_company_id())) with check (company_id = (select public.current_company_id()))', t);
  end loop;
end $$;

commit;

-- Tekshirish: select count(*) from public.wms_suppliers; select count(*) from public.wms_purchases;
-- Qaytarish:  drop table public.wms_purchases, public.wms_suppliers;
