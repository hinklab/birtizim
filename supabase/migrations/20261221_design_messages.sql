-- Dizayn chati (C variant, 2026-12-02): Telegram'dagi "Texnik zadaniya" / "Dizayn tayyor" guruhlari o'rniga.
-- Har buyurtma ichida menejer ↔ dizayner yozishmasi: matn, fayl (order_files, kind 'chat'), ovoz, video, rasm;
-- CRM mijoz chatidan yuborilgan media (crm/media/... kalitlari); dizayner variantlari va tasdiq/tuzatish.

-- 1. Chat fayllari uchun order_files.kind = 'chat'
alter table public.order_files drop constraint if exists order_files_kind_check;
alter table public.order_files add constraint order_files_kind_check
  check (kind in ('pdf', 'cover', 'approval', 'photo', 'design', 'other', 'preview', 'chat'));

-- 2. Xabarlar
create table if not exists public.design_messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  author_id uuid references public.employees(id) on delete set null,
  author_role text,
  text text check (text is null or char_length(text) <= 4000),
  -- Ilova: buyurtma fayli (order_files) yoki CRM media (R2 kalit) — bittasi
  file_id uuid references public.order_files(id) on delete set null,
  media jsonb,
  -- CRM chatidan yuborilgan bo'lsa: mijoz xabarining asl vaqti va kanali
  forwarded_from text check (forwarded_from is null or forwarded_from in ('client', 'manager', 'bot')),
  forwarded_at timestamptz,
  -- Dizayner varianti: raqam va menejer qarori
  version integer check (version is null or version > 0),
  review text check (review is null or review in ('approved', 'changes')),
  review_note text check (review_note is null or char_length(review_note) <= 2000),
  reviewed_by uuid references public.employees(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists design_messages_order_idx on public.design_messages (order_id, created_at);

-- 3. Kim qaysi buyurtma chatini qachongacha o'qigan (o'qilmaganlar soni uchun)
create table if not exists public.design_reads (
  order_id uuid not null references public.orders(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (order_id, employee_id)
);

-- RLS: o'qish — tizimga kirgan xodimlar (Realtime yangilanishi uchun); yozish — faqat server (service role)
alter table public.design_messages enable row level security;
alter table public.design_reads enable row level security;
drop policy if exists design_messages_read on public.design_messages;
create policy design_messages_read on public.design_messages for select to authenticated using (true);
drop policy if exists design_reads_read on public.design_reads;
create policy design_reads_read on public.design_reads for select to authenticated using (true);

-- Realtime
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'design_messages') then
    alter publication supabase_realtime add table public.design_messages;
  end if;
end $$;
