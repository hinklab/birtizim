-- Chat: «javob shart emas» belgisi (2026-12-12, chat rejasi 3-bosqich). Faqat QO'SHADI — mavjud jadvallar o'zgarmaydi. Jonli bazaga qo'yildi: 2026-12-12.
--
-- Chatda «javob kutyapti» — oxirgi xabar mijozdan bo'lgan suhbat. Mijoz «rahmat» deb yozsa, menejer javob yozmaguncha
-- suhbat abadiy «javob kutyapti» bo'lib turardi. Endi menejer «Javob shart emas»ni bosadi: shu vaqt bu jadvalga yoziladi
-- va suhbat ro'yxatdan chiqadi. Mijoz keyin yana yozsa (xabar vaqti belgidan keyin) — suhbat yana «javob kutyapti».
--   key: 'lead:<lid id>' yoki 'tg:<Telegram chat id>' (lidsiz suhbat — eski mijoz)

begin;

create table if not exists public.crm_chat_reads (
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  key text not null,
  read_at timestamptz not null default now(),
  read_by uuid references public.employees(id) on delete set null,
  primary key (company_id, key)
);

-- Faqat server o'qiydi va yozadi (o'z kompaniyasi), calls va crm_day_notes kabi
alter table public.crm_chat_reads enable row level security;
drop policy if exists tenant_all on public.crm_chat_reads;
create policy tenant_all on public.crm_chat_reads for all to tenant_server
  using (company_id = (select public.current_company_id()))
  with check (company_id = (select public.current_company_id()));

commit;

-- Tekshirish: select count(*) from public.crm_chat_reads;
-- Qaytarish:  drop table public.crm_chat_reads;
