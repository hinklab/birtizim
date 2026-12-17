-- Tizim 3 (2026-12-17): xodimlarning bazadagi to'g'ridan-to'g'ri huquqlarini toraytirish.
--
-- Muammo: 20261205_a1_close_anon.sql va 01_base_fixes.sql da "kirgan har bir xodimga hammasi ruxsat" qoidasi turardi.
-- Sayt tugmalari rolga qarab yopiq, lekin xodim o'z sessiyasi bilan bazaga to'g'ridan-to'g'ri murojaat qilsa — o'z rolini
-- 'admin' ga o'zgartira, kirim-chiqimni o'chira, mijozlar bazasini o'chira olardi (faqat o'z kompaniyasi ichida).
--
-- Endi: sayt brauzerdan haqiqatan ishlatadigan amallargina qoladi. Server (tenant_server, service_role) o'zgarmaydi.
--
-- SHART: avval sayt kodi yangilangan bo'lishi kerak (/api/orders/[id]/issue). Aks holda "Muammo hal qilindi" tugmasi ishlamaydi.
-- Hech qanday ma'lumot o'zgarmaydi va o'chmaydi — faqat huquqlar.

begin;

-- ── 1. Joriy foydalanuvchining roli (faol xodim; bloklangan yoki xodim bo'lmasa — null)
create or replace function public.browser_role() returns text
language sql stable security definer set search_path = public as $$
  select lower(e.role::text) from public.employees e
  where e.auth_user_id = auth.uid() and coalesce(e.is_active, true) limit 1
$$;
revoke all on function public.browser_role() from public, anon;
grant execute on function public.browser_role() to authenticated;

-- ── 2. Shu jadvallardagi eski keng ruxsatlar olib tashlanadi (server siyosati va kompaniya cheklovi qoladi)
do $$
declare p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and policyname not in ('tenant_all', 'company_scope')
      and tablename in ('orders', 'order_items', 'order_history', 'order_counters', 'price_settings', 'agency_settings',
                        'employees', 'clients', 'expenses', 'payments', 'daily_billings', 'attendance', 'salary_records',
                        'production_queue', 'client_reminders', 'client_hashtag_aliases', 'notifications')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- ── 3. O'qish: ish taxtasi va kartalar uchun hamma xodimga (faqat o'z kompaniyasi — company_scope)
do $$
declare t text;
begin
  foreach t in array array['orders', 'order_items', 'order_history', 'order_counters', 'price_settings', 'agency_settings',
                           'employees', 'clients']
  loop
    execute format('create policy browser_read on public.%I for select to authenticated using ((select public.browser_role()) is not null)', t);
  end loop;
end $$;

-- Pul: faqat admin, menejer, hisobchi, sotuvchi ko'radi. Yozish — faqat server orqali
create policy browser_read on public.expenses for select to authenticated
  using ((select public.browser_role()) in ('admin', 'manager', 'accountant', 'sales'));
create policy browser_read on public.payments for select to authenticated
  using ((select public.browser_role()) in ('admin', 'manager', 'accountant', 'sales'));

-- ── 4. Yozish: faqat Mijozlar sahifasi va yangi buyurtma formasi ishlatadigan amallar
create policy browser_insert on public.clients for insert to authenticated
  with check ((select public.browser_role()) in ('admin', 'manager', 'sales'));
create policy browser_update on public.clients for update to authenticated
  using ((select public.browser_role()) in ('admin', 'manager', 'sales'))
  with check ((select public.browser_role()) in ('admin', 'manager', 'sales'));
create policy browser_delete on public.clients for delete to authenticated
  using ((select public.browser_role()) in ('admin', 'manager'));
-- Mijoz butunlay o'chirilganda buyurtmalari "mijozsiz" qilinadi (ClientsClient.tsx)
create policy browser_update on public.orders for update to authenticated
  using ((select public.browser_role()) in ('admin', 'manager'))
  with check ((select public.browser_role()) in ('admin', 'manager'));
create policy browser_rw on public.client_reminders for all to authenticated
  using ((select public.browser_role()) in ('admin', 'manager', 'sales'))
  with check ((select public.browser_role()) in ('admin', 'manager', 'sales'));
create policy browser_rw on public.client_hashtag_aliases for all to authenticated
  using ((select public.browser_role()) in ('admin', 'manager', 'sales'))
  with check ((select public.browser_role()) in ('admin', 'manager', 'sales'));
-- Eski bildirishnomalar: har kim faqat o'zinikini
create policy browser_own_read on public.notifications for select to authenticated
  using (employee_id = (select public.current_employee_id()));
create policy browser_own_update on public.notifications for update to authenticated
  using (employee_id = (select public.current_employee_id()))
  with check (employee_id = (select public.current_employee_id()));
-- daily_billings, attendance, salary_records, production_queue — brauzer ishlatmaydi: ruxsat yo'q

-- ── 5. Kirim saqlash funksiyasi: boshqa kompaniyaning yozuviga tegmaydi (RLS'ni chetlab o'tadi, shuning uchun o'zi tekshiradi)
create or replace function public.finance_save_income(
  p_id uuid, p_client_id uuid, p_amount numeric, p_method text, p_date date,
  p_description text, p_allocations jsonb, p_added_by uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := public.current_company_id(); -- server tokenidagi kompaniya; tizim (service_role) so'rovida null — cheklov yo'q
  v_id uuid := p_id;
  v_alloc jsonb;
  v_order record;
  v_ob record;
  v_amt numeric;
  v_sum numeric := 0;
  v_paid_other numeric;
  v_cat text := case when p_method = 'cash' then 'income_cash' else 'income' end;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'Summa noldan katta bölishi kerak'; end if;
  if p_date is null then raise exception 'Sana kiritilmagan'; end if;
  if coalesce(trim(p_description), '') = '' then raise exception 'Mijoz yoki izoh kiritilmagan'; end if;
  if p_client_id is not null and v_company is not null
     and not exists (select 1 from public.clients c where c.id = p_client_id and c.company_id = v_company) then
    raise exception 'Mijoz topilmadi';
  end if;

  if v_id is null then
    insert into public.expenses (category, amount, description, date, added_by, client_id, created_at)
    values (v_cat, abs(p_amount), trim(p_description), p_date, p_added_by, p_client_id, now())
    returning id into v_id;
  else
    update public.expenses set category = v_cat, amount = abs(p_amount), description = trim(p_description),
      date = p_date, client_id = p_client_id
    where id = v_id and (v_company is null or company_id = v_company);
    if not found then raise exception 'Kirim topilmadi'; end if;
    delete from public.payments where expense_id = v_id;
  end if;

  for v_alloc in select * from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) loop
    v_amt := (v_alloc->>'amount')::numeric;
    if v_amt is null or v_amt <= 0 then continue; end if;
    if p_client_id is null then raise exception 'Buyurtmaga taqsimlaş uçun mijozni tanlang'; end if;

    if v_alloc ? 'opening_id' then
      select id, client_id, amount into v_ob
        from public.client_opening_balances
        where id = (v_alloc->>'opening_id')::uuid and (v_company is null or company_id = v_company) for update;
      if not found then raise exception 'Qoldiq topilmadi'; end if;
      if v_ob.client_id is distinct from p_client_id then raise exception 'Qoldiq boşqa mijozniki'; end if;
      select coalesce(sum(amount), 0) into v_paid_other from public.payments where opening_balance_id = v_ob.id;
      if v_amt > v_ob.amount - v_paid_other then
        raise exception 'Qoldiq: qarzdan köp summa (qarz % söm)', greatest(v_ob.amount - v_paid_other, 0);
      end if;
      insert into public.payments (order_id, opening_balance_id, type, amount, method, expense_id, notes, created_at)
      values (null, v_ob.id, 'payment', v_amt, coalesce(p_method, 'card'), v_id, null, now());
    else
      select id, client_id, order_number, coalesce(total_amount, 0) as total into v_order
        from public.orders
        where id = (v_alloc->>'order_id')::uuid and (v_company is null or company_id = v_company) for update;
      if not found then raise exception 'Buyurtma topilmadi'; end if;
      if v_order.client_id is distinct from p_client_id then
        raise exception '% boşqa mijozning buyurtmasi', v_order.order_number;
      end if;
      select coalesce(sum(amount), 0) into v_paid_other from public.payments where order_id = v_order.id;
      if v_amt > v_order.total - v_paid_other then
        raise exception '%: qarzdan köp summa (qarz % söm)', v_order.order_number, greatest(v_order.total - v_paid_other, 0);
      end if;
      insert into public.payments (order_id, type, amount, method, expense_id, notes, created_at)
      values (v_order.id, 'payment', v_amt, coalesce(p_method, 'card'), v_id, null, now());
    end if;
    v_sum := v_sum + v_amt;
  end loop;

  if v_sum > abs(p_amount) then raise exception 'Taqsimlangan summa kirimdan köp'; end if;
  return v_id;
end $$;

commit;

-- ── Tekshirish: har jadvalda qaysi ruxsat qolgani (qual = 'true' bo'lgan yozish ruxsati qolmasligi kerak)
select tablename, policyname, cmd, roles, qual from pg_policies
where schemaname = 'public' and 'authenticated' = any (roles) and policyname <> 'company_scope'
order by tablename, cmd;

-- ── Orqaga qaytarish (muammo chiqsa): shu jadvallarga avvalgi keng ruxsat
-- do $$ declare t text; begin
--   foreach t in array array['orders','order_items','order_history','order_counters','price_settings','agency_settings','employees',
--     'clients','expenses','payments','client_reminders','client_hashtag_aliases','notifications'] loop
--     execute format('drop policy if exists rollback_all on public.%I', t);
--     execute format('create policy rollback_all on public.%I for all to authenticated using (true) with check (true)', t);
--   end loop; end $$;
