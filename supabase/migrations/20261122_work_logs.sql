-- KPI 1-qadam: "Bajarildi" bosilganda kim ishlagani yoziladi (ball hali hisoblanmaydi va ko'rsatilmaydi).
-- Faqat QO'SHADI — mavjud jadvallar va ma'lumot o'zgarmaydi.
-- Har ishtirokchi — alohida qator; ulush (share) teng bo'linadi (2 kishi → 0.5 dan).
-- Ish qayta ochilsa ("Qaytarish") yozuv o'chirilmaydi, voided_at belgilanadi (tarix saqlanadi).
-- Buyurtma o'chirilsa ham yozuv qoladi (order_id null bo'ladi, order_number va kitob ma'lumoti nusxasi saqlanadi).

create table if not exists public.work_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  order_number text,
  stage text not null check (stage in ('print', 'cutting')),
  track text not null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  share numeric(6,4) not null default 1 check (share > 0 and share <= 1),
  -- Ball keyin hisoblanadi — kerakli kitob ma'lumoti shu paytdagi holatda saqlanadi
  quantity integer,
  pages integer,
  format text,
  marked_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz
);

create index if not exists work_logs_employee_idx on public.work_logs (employee_id, created_at desc);
create index if not exists work_logs_order_track_idx on public.work_logs (order_id, track);

alter table public.work_logs enable row level security;
-- Brauzer to'g'ridan-to'g'ri o'qimaydi/yozmaydi: hammasi server (service role) orqali
drop policy if exists "work_logs_no_client" on public.work_logs;
