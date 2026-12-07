-- Dizayn so'rovi (A + B, 2026-12-02): buyurtma yozilmasdan dizayn qildirish.
--  A — CRM lidi ichida "Dizayn kerak" (lead_id); B — CRM'siz, mijozga (client_id) yoki faqat ism/telefonga.
-- Dizayner ishlaydi, menejer tasdiqlaydi; mijoz rozi bo'lsa — "Buyurtmaga aylantirish" (order_id, chat va fayllar
-- buyurtmaga ko'chadi), ketsa — "Bekor — ketdi" (sababi bilan). Buyurtma yozib, keyin bekor qilish shart emas.

create table if not exists public.design_requests (
  id uuid primary key default gen_random_uuid(),
  number integer generated always as identity,
  title text not null check (char_length(trim(title)) between 2 and 200),
  brief text check (brief is null or char_length(brief) <= 4000),
  client_id uuid references public.clients(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  -- CRM'siz va bazada yo'q mijoz uchun
  contact_name text check (contact_name is null or char_length(contact_name) <= 200),
  contact_phone text check (contact_phone is null or char_length(contact_phone) <= 40),
  deadline date,
  status text not null default 'new' check (status in ('new', 'in_work', 'review', 'approved', 'converted', 'lost')),
  lost_reason text check (lost_reason is null or char_length(lost_reason) <= 500),
  designer_id uuid references public.employees(id) on delete set null,
  created_by uuid references public.employees(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists design_requests_status_idx on public.design_requests (status, created_at desc);
create index if not exists design_requests_lead_idx on public.design_requests (lead_id);
create index if not exists design_requests_client_idx on public.design_requests (client_id);

-- Chat: xabar buyurtmaga YOKI dizayn so'roviga tegishli
alter table public.design_messages alter column order_id drop not null;
alter table public.design_messages add column if not exists request_id uuid references public.design_requests(id) on delete cascade;
alter table public.design_messages drop constraint if exists design_messages_target_check;
alter table public.design_messages add constraint design_messages_target_check check (order_id is not null or request_id is not null);
create index if not exists design_messages_request_idx on public.design_messages (request_id, created_at);

create table if not exists public.design_request_reads (
  request_id uuid not null references public.design_requests(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (request_id, employee_id)
);

-- RLS: o'qish — tizimga kirgan xodimlar (Realtime uchun); yozish — faqat server
alter table public.design_requests enable row level security;
alter table public.design_request_reads enable row level security;
drop policy if exists design_requests_read on public.design_requests;
create policy design_requests_read on public.design_requests for select to authenticated using (true);
drop policy if exists design_request_reads_read on public.design_request_reads;
create policy design_request_reads_read on public.design_request_reads for select to authenticated using (true);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'design_requests') then
    alter publication supabase_realtime add table public.design_requests;
  end if;
end $$;
