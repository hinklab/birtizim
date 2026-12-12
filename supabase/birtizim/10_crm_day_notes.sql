-- Kunlik gaplashish va sabab (2026-12-12). Faqat QO'SHADI — mavjud jadvallar o'zgarmaydi. Jonli bazaga qo'yildi: 2026-12-12.
--
-- Har menejer kuniga 1,5 soat (sozlamada o'zgaradi) mijoz bilan gaplashishi kerak — vaqt Moi zvonki
-- qo'ng'iroqlaridan (calls.duration) hisoblanadi. Yetmagan kuni menejer sabab yozadi ("Bugun bajara olmadim"):
-- shu jadvalga, xodim + kun bo'yicha bitta yozuv. Rahbar va admin Analitikada ko'radi.

begin;

create table if not exists public.crm_day_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  day date not null,                              -- Toshkent kuni
  kind text not null default 'talk' check (kind in ('talk')),
  talk_min int not null default 0,                -- yozilgan paytdagi gaplashish vaqti, daqiqa
  target_min int not null default 90,             -- o'sha kungi maqsad, daqiqa
  reason text not null,                           -- tanlangan sabab (qisqa)
  note text,                                      -- menejerning o'z izohi
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, employee_id, day, kind)
);

create index if not exists crm_day_notes_day_idx on public.crm_day_notes (company_id, day desc);

-- Faqat server o'qiydi va yozadi (o'z kompaniyasi), calls jadvali kabi
alter table public.crm_day_notes enable row level security;
drop policy if exists tenant_all on public.crm_day_notes;
create policy tenant_all on public.crm_day_notes for all to tenant_server
  using (company_id = (select public.current_company_id()))
  with check (company_id = (select public.current_company_id()));

commit;

-- Tekshirish: select count(*) from public.crm_day_notes;
-- Qaytarish:  drop table public.crm_day_notes;
