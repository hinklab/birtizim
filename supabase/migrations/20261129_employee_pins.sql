-- PIN kod bilan kirish: sayt yopib ochilganda (login sessiyasi tirik bo'lsa ham) 4 xonali PIN so'raladi.
-- Har xodim o'zi Sozlamalarda yoqadi/o'zgartiradi. PIN faqat xesh (scrypt + tuz) ko'rinishida saqlanadi.
-- Jadval faqat server (service role) uchun: RLS yoqilgan, siyosat yo'q — brauzer o'qiy olmaydi.

create table if not exists public.employee_pins (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.employee_pins enable row level security;
