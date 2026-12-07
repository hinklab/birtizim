-- CRM: Call center lidlar bo'limi (2026-11-26). Reja: REJA-call-center-crm.md
-- Bosqichlar: new (Yangi so'rov) → no_answer (Telefonni ko'tarmadi) → thinking (O'ylab ko'raman)
--             → in_progress (Jarayon) | lost (Bekor). Yakunlandi — ustun emas: result = 'won' + arxiv.
-- Brauzer faqat O'QIYDI (jonli yangilanish uchun); hamma yozish — server API orqali (service_role).

begin;

-- ── Sabablar (admin tahrirlaydi): "O'ylab ko'raman" va "Bekor" uchun
create table if not exists public.lead_reasons (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('thinking', 'lost')),
  label text not null,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.lead_reasons (kind, label, sort)
select * from (values
  ('thinking', 'Maslahatlaşadi', 1),
  ('thinking', 'PDF tayyor emas', 2),
  ('thinking', 'Narxni soliştiryapti', 3),
  ('thinking', 'Pul yiğyapti', 4),
  ('thinking', 'Şunçaki öylaydi', 5),
  ('lost', 'Narx qimmat', 1),
  ('lost', 'Şunçaki qiziqqan', 2),
  ('lost', 'Raqobatçini tanladi', 3),
  ('lost', 'Muddat töğri kelmadi', 4),
  ('lost', 'Tiraj kiçik', 5),
  ('lost', 'Javob bermadi', 6),
  ('lost', 'Notöğri raqam yoki spam', 7),
  ('lost', 'Biz qilmaydigan xizmat', 8)
) as v(kind, label, sort)
where not exists (select 1 from public.lead_reasons);

-- ── Lidlar
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source text not null default 'Instagram DM',
  -- Kontakt: kamida bittasi (telefon majburiy emas)
  phone text,                 -- +998XXXXXXXXX ko'rinishida
  telegram text,              -- username, @ siz
  instagram text,             -- profil (username), @ siz
  contact_raw text,           -- kelgan asl matn
  first_message text,
  messages jsonb not null default '[]'::jsonb,   -- oldingi xabarlar: [{ text, at }]
  request jsonb not null default '{}'::jsonb,    -- so'rov tafsiloti: { book_type, copies, format, amount }
  stage text not null default 'new' check (stage in ('new', 'no_answer', 'thinking', 'in_progress', 'lost')),
  result text check (result in ('won')),         -- Yakunlandi (buyurtma yopildi) → arxiv
  reason_id uuid references public.lead_reasons(id) on delete set null,
  reason_note text,
  next_contact_at date,                          -- O'ylab ko'raman: keyingi aloqa sanasi (majburiy)
  attempts int not null default 0,               -- Telefonni ko'tarmadi: urinishlar
  last_attempt_at timestamptz,
  first_contact_at timestamptz,                  -- birinchi marta bog'lanilgan vaqt (javob tezligi)
  assigned_to uuid references public.employees(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  repeat_count int not null default 0,           -- qayta yozdi
  last_inbound_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint leads_has_contact check (coalesce(phone, telegram, instagram, contact_raw) is not null)
);
create index if not exists leads_stage_idx on public.leads (stage, last_inbound_at desc) where archived_at is null;
create index if not exists leads_phone_idx on public.leads (phone) where phone is not null;
create index if not exists leads_telegram_idx on public.leads (lower(telegram)) where telegram is not null;
create index if not exists leads_instagram_idx on public.leads (lower(instagram)) where instagram is not null;
create index if not exists leads_assigned_idx on public.leads (assigned_to);
create index if not exists leads_order_idx on public.leads (order_id) where order_id is not null;

-- ── Aloqa tarixi: har qo'ng'iroq, izoh, bosqich o'zgarishi
create table if not exists public.lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  created_at timestamptz not null default now(),
  actor_id uuid references public.employees(id) on delete set null,
  type text not null check (type in ('created', 'repeat', 'call', 'note', 'stage', 'assign', 'order_link', 'won')),
  from_stage text,
  to_stage text,
  note text,
  details jsonb not null default '{}'::jsonb
);
create index if not exists lead_events_lead_idx on public.lead_events (lead_id, created_at desc);

-- ── Ruxsatlar: brauzer faqat o'qiydi. Admin — hammasi; menejer — o'zinikilari va hali biriktirilmaganlar
alter table public.leads enable row level security;
alter table public.lead_events enable row level security;
alter table public.lead_reasons enable row level security;

drop policy if exists leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated
  using (is_admin_user() or assigned_to = current_employee_id() or assigned_to is null);
drop policy if exists lead_events_read on public.lead_events;
create policy lead_events_read on public.lead_events for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_id and (is_admin_user() or l.assigned_to = current_employee_id() or l.assigned_to is null)));
drop policy if exists lead_reasons_read on public.lead_reasons;
create policy lead_reasons_read on public.lead_reasons for select to authenticated using (true);

revoke all on public.leads, public.lead_events, public.lead_reasons from anon;
grant select on public.leads, public.lead_events, public.lead_reasons to authenticated;

-- Jonli yangilanish
alter publication supabase_realtime add table public.leads;

commit;

select (select count(*) from public.lead_reasons) as sabablar,
       (select count(*) from pg_tables where schemaname = 'public' and tablename in ('leads', 'lead_events', 'lead_reasons')) as jadvallar;
