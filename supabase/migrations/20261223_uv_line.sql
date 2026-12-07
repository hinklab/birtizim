-- UV pechat liniyasi (egasi, 2026-12-07).
-- Alohida "UV xodim": öz Kanbani (PDF buyurtma | Dizayn | UV | Tayyor), Dizaynda faqat UV, alohida CRM
-- (faqat UV Instagram profilidan kelgan lidlar, zavod menejerlariga körinmaydi).
-- Faqat QÖŞADI: mavjud buyurtma va lidlar 'factory' bölib qoladi.

-- 1. 'uv' ruxsat darajasi (employees.role va employee_positions.access_role cheklovlari)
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
  check (role in ('admin', 'manager', 'sales', 'designer', 'printer', 'worker', 'accountant', 'uv'));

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
  check (access_role in ('admin', 'manager', 'sales', 'designer', 'printer', 'worker', 'accountant', 'uv'));

-- "UV xodim" lavozimi (2026-12-07 da 'worker' bilan qöşilgan edi) va unga biriktirilgan xodimlar → 'uv'
update public.employee_positions set access_role = 'uv' where name = 'UV xodim';
update public.employees set role = 'uv'
where position_id in (select id from public.employee_positions where name = 'UV xodim');

-- 2. Buyurtma liniyasi: 'factory' (kitob zavodi) yoki 'uv' (UV pechat)
alter table public.orders add column if not exists line text not null default 'factory';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_line_check') then
    alter table public.orders add constraint orders_line_check check (line in ('factory', 'uv'));
  end if;
end $$;
create index if not exists orders_line_uv_idx on public.orders (stage) where line = 'uv';

-- 3. Lid liniyasi: UV Instagram profilidan kelgan lidlar — 'uv'
alter table public.leads add column if not exists line text not null default 'factory';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'leads_line_check') then
    alter table public.leads add constraint leads_line_check check (line in ('factory', 'uv'));
  end if;
end $$;
create index if not exists leads_line_idx on public.leads (line);

-- 4. Joriy foydalanuvçi UV xodimmi
create or replace function public.is_uv_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.employees e
    where e.auth_user_id = auth.uid() and lower(e.role) = 'uv' and coalesce(e.is_active, true)
  )
$$;
revoke all on function public.is_uv_user() from anon;
grant execute on function public.is_uv_user() to authenticated;

-- 5. Lidlarni öqiş: admin — hammasi; UV xodim — faqat UV lidlar; qolganlar — faqat zavod lidlari (avvalgi qoida)
drop policy if exists leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated
  using (
    is_admin_user()
    or (line = 'uv' and is_uv_user())
    or (line = 'factory' and not is_uv_user() and (assigned_to = current_employee_id() or assigned_to is null))
  );
drop policy if exists lead_events_read on public.lead_events;
create policy lead_events_read on public.lead_events for select to authenticated
  using (exists (
    select 1 from public.leads l where l.id = lead_id and (
      is_admin_user()
      or (l.line = 'uv' and is_uv_user())
      or (l.line = 'factory' and not is_uv_user() and (l.assigned_to = current_employee_id() or l.assigned_to is null))
    )
  ));
