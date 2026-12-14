-- HR: Darsliklar (video + matn + test) va Onlayn vaqt (2026-12-14, egasi tasdiqlagan reja; Trello «Darslik 1–5», «Onlayn 1–5»).
-- Faqat QO'SHADI — mavjud jadvallar o'zgarmaydi. 08_callcenter_training.sql (crm_lessons) bilan bog'liq emas.

begin;

-- ── 1. Darsliklar
create table if not exists public.hr_lessons (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  title text not null,
  description text not null default '',
  positions uuid[] not null default '{}',      -- kim uchun: lavozimlar (employee_positions.id); bo'sh — hammaga
  video_key text,                              -- R2 kaliti (lessons/...); fayl R2 dan o'chirilmaydi
  video_size bigint,
  video_type text,
  duration_s int,
  transcript text not null default '',         -- video matni (ElevenLabs yoki qo'lda)
  quiz_size int not null default 5,            -- har xodimga nechta savol
  pass_score int not null default 4,           -- o'tish uchun to'g'ri javoblar
  quiz_published boolean not null default false,
  position int not null default 0,
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz                      -- o'chirish = arxiv
);
create index if not exists hr_lessons_company_idx on public.hr_lessons (company_id, position);

-- Savollar banki (~15 ta): 4 variant, bittasi to'g'ri (0 dan sanaladi)
create table if not exists public.hr_lesson_questions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  lesson_id uuid not null references public.hr_lessons(id) on delete cascade,
  question text not null,
  options jsonb not null default '[]'::jsonb,
  correct int not null default 0,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists hr_lesson_questions_lesson_idx on public.hr_lesson_questions (lesson_id, position);

-- Xodimning darslikdagi holati: qayergacha ko'rdi, unga biriktirilgan 5 ta savol, test natijasi
create table if not exists public.hr_lesson_progress (
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  lesson_id uuid not null references public.hr_lessons(id) on delete cascade,
  watched_s int not null default 0,            -- eng uzoq ko'rilgan joy (soniya)
  completed_at timestamptz,                    -- 90% ko'rildi
  question_ids uuid[] not null default '{}',   -- biriktirilgan savollar (qayta topshirganda ham shular)
  attempts int not null default 0,
  best_score int,
  passed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (employee_id, lesson_id)
);
create index if not exists hr_lesson_progress_lesson_idx on public.hr_lesson_progress (lesson_id);

create table if not exists public.hr_quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  lesson_id uuid not null references public.hr_lessons(id) on delete cascade,
  score int not null,
  total int not null,
  passed boolean not null,
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists hr_quiz_attempts_emp_idx on public.hr_quiz_attempts (employee_id, lesson_id, created_at desc);

-- ── 2. Onlayn vaqt: brauzer varag'i yozgan oraliqlar
--   active — sayt ko'rinib turibdi, oyna tanlangan, oxirgi 10 daqiqada harakat bor
--   idle   — sayt ochiq va tanlangan, lekin 10 daqiqadan ko'p harakat yo'q
--   away   — sayt ochiq, lekin boshqa varaq yoki dasturda
--   (oraliq yo'q vaqt — oflayn). Bir nechta varaq — hisobotda birlashtiriladi, ikki marta sanalmaydi.
create table if not exists public.presence_spans (
  id bigint generated always as identity primary key,
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  client_id text not null,                     -- varaq belgisi (tasodifiy)
  state text not null check (state in ('active', 'idle', 'away')),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (employee_id, client_id, started_at)  -- qayta yuborilsa — ustiga yoziladi (ended_at uzayadi)
);
create index if not exists presence_spans_company_idx on public.presence_spans (company_id, started_at);
create index if not exists presence_spans_emp_idx on public.presence_spans (employee_id, started_at);

-- Faqat server o'qiydi va yozadi (o'z kompaniyasi). Brauzerga to'g'ridan-to'g'ri ruxsat yo'q.
do $$
declare t text;
begin
  foreach t in array array['hr_lessons', 'hr_lesson_questions', 'hr_lesson_progress', 'hr_quiz_attempts', 'presence_spans'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_all on public.%I', t);
    execute format('create policy tenant_all on public.%I for all to tenant_server '
      || 'using (company_id = (select public.current_company_id())) with check (company_id = (select public.current_company_id()))', t);
  end loop;
end $$;

commit;

-- Tekshirish: select count(*) from public.hr_lessons; select count(*) from public.presence_spans;
-- Qaytarish:  drop table public.hr_quiz_attempts, public.hr_lesson_progress, public.hr_lesson_questions, public.hr_lessons, public.presence_spans;
