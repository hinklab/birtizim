-- CRM vazifalari: menejerning muddatli ishi ("ertaga qo'ng'iroq qilish", "taklif yuborish").
-- Lidga bog'lanishi mumkin (lid o'chsa — vazifa ham o'chadi) yoki mustaqil bo'ladi.
-- Yozish va o'qish faqat server API orqali (service_role) — brauzer to'g'ridan-to'g'ri murojaat qilmaydi.

create table if not exists public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  due_at timestamptz not null,
  lead_id uuid references public.leads(id) on delete cascade,
  assigned_to uuid references public.employees(id) on delete set null,
  created_by uuid references public.employees(id) on delete set null,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- Ochiq vazifalar muddat bo'yicha (asosiy ro'yxat) va lid oynasi uchun
create index if not exists crm_tasks_open_idx on public.crm_tasks (assigned_to, due_at) where done_at is null;
create index if not exists crm_tasks_lead_idx on public.crm_tasks (lead_id) where lead_id is not null;

alter table public.crm_tasks enable row level security;
revoke all on public.crm_tasks from anon, authenticated;
