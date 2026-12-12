-- Qo'ng'iroqlar va yozuvlar ("Moi zvonki", 2026-12-12). Faqat QO'SHADI — mavjud jadvallar o'zgarmaydi.
--
-- Telefondagi "Moi zvonki" ilovasi qo'ng'iroqni yozadi va o'z bulutiga yuklaydi. Qo'ng'iroq tugaganda u saytga
-- xabar yuboradi (webhook call.finish). Server qo'ng'iroqni Moi zvonki API'sidan qayta so'rab tasdiqlaydi
-- (webhook'da imzo yo'q), yozuvni Cloudflare R2'ga ko'chiradi (Moi zvonki'da 30 kun turadi, bizda — doimiy)
-- va raqam bo'yicha lid/mijozga bog'laydi. Avvalgi qo'ng'iroqlar ham shu jadvalga import qilinadi (calls.list).

begin;

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  provider text not null default 'moizvonki',
  ext_id text not null,                          -- Moi zvonki: db_call_id
  direction text not null check (direction in ('in', 'out')),
  phone text,                                    -- mijoz raqami, +998XXXXXXXXX
  contact_name text,                             -- telefon kontaktlaridagi nom
  employee_id uuid references public.employees(id) on delete set null,
  provider_user text,                            -- Moi zvonki xodimi (email), xodimga bog'lash uchun
  started_at timestamptz not null,
  answered_at timestamptz,
  ended_at timestamptz,
  duration int not null default 0,               -- soniya
  answered boolean not null default false,
  recording_status text not null default 'none'  -- none: yozuv yo'q; pending: ko'chirilmoqda; saved: R2'da; failed: ko'chmadi
    check (recording_status in ('none', 'pending', 'saved', 'failed')),
  recording_key text,                            -- R2 kaliti: calls/<kompaniya>/<yyyy-mm>/<id>.mp3
  recording_error text,
  lead_id uuid references public.leads(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (company_id, provider, ext_id)
);

create index if not exists calls_company_started_idx on public.calls (company_id, started_at desc);
create index if not exists calls_phone_idx on public.calls (company_id, phone);
create index if not exists calls_lead_idx on public.calls (lead_id) where lead_id is not null;
create index if not exists calls_employee_idx on public.calls (employee_id, started_at desc);
create index if not exists calls_pending_idx on public.calls (recording_status) where recording_status in ('pending', 'failed');

-- Faqat server o'qiydi va yozadi (o'z kompaniyasi). Brauzerga ruxsat yo'q — yozuv vaqtinchalik imzolangan havola bilan ochiladi.
alter table public.calls enable row level security;
drop policy if exists tenant_all on public.calls;
create policy tenant_all on public.calls for all to tenant_server
  using (company_id = (select public.current_company_id()))
  with check (company_id = (select public.current_company_id()));

commit;

-- Tekshirish: select count(*), count(*) filter (where recording_status = 'saved') from public.calls;
-- Qaytarish:  drop table public.calls;   (R2'dagi yozuvlar o'chmaydi — birtizim R2'dan fayl o'chirmaydi)
