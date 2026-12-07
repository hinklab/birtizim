-- Hisobchi (accountant) ruxsat darajasi — 2026-12-01.
-- Moliya to'liq (jamlar bilan), mijozlar; Kanban, CRM, sozlamalar yo'q. Faqat QO'SHADI — mavjud ma'lumot o'zgarmaydi.

-- 1. employees.role cheklovi
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.employees'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.employees drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.employees add constraint employees_role_check
  check (role in ('admin', 'manager', 'sales', 'designer', 'printer', 'worker', 'accountant'));

-- 2. employee_positions.access_role cheklovi
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.employee_positions'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%access_role%'
  loop
    execute format('alter table public.employee_positions drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.employee_positions add constraint employee_positions_access_role_check
  check (access_role in ('admin', 'manager', 'sales', 'designer', 'printer', 'worker', 'accountant'));

-- 3. Lavozim
insert into public.employee_positions (name, access_role) values ('Hisobçi', 'accountant')
on conflict do nothing;
