-- 13_browser_rights.sql ni qaytarish (2026-12-17). Faqat muammo chiqsa ishlatiladi.
-- 13 qo'yilishidan oldin jonli bazadan olingan holat (pg_policies, 55 ta qoida): xodim (authenticated) qoidalari qayta yaratiladi,
-- 13 qo'shgan browser_* qoidalari o'chiriladi. Server (tenant_all) va kompaniya cheklovi (company_scope) qoidalariga tegilmaydi.
-- finance_save_income yangi (kompaniya tekshiruvli) holicha qoladi — u eski chaqiruvlar bilan mos.

begin;

do $$
declare p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public' and policyname like 'browser\_%'
      and tablename in ('orders', 'order_items', 'order_history', 'order_counters', 'price_settings', 'agency_settings',
                        'employees', 'clients', 'expenses', 'payments', 'daily_billings', 'attendance', 'salary_records',
                        'production_queue', 'client_reminders', 'client_hashtag_aliases', 'notifications')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy a1_authenticated_all on public.agency_settings as permissive for all to authenticated using (true) with check (true);
create policy allow_read_agency_settings on public.agency_settings as permissive for select to authenticated using (true);
create policy allow_write_agency_settings on public.agency_settings as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.attendance as permissive for all to authenticated using (true) with check (true);
create policy client_reminders_rw on public.client_reminders as permissive for all to authenticated using (true) with check (true);
create policy admin_all_clients on public.clients as permissive for all to authenticated using (true) with check (true);
create policy "Allow public delete daily_billings" on public.daily_billings as permissive for delete to authenticated using (true);
create policy "Allow public insert daily_billings" on public.daily_billings as permissive for insert to authenticated with check (true);
create policy "Allow public read daily_billings" on public.daily_billings as permissive for select to authenticated using (true);
create policy "Allow public update daily_billings" on public.daily_billings as permissive for update to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.employees as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.expenses as permissive for all to authenticated using (true) with check (true);
create policy notifications_authenticated_all on public.notifications as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.order_counters as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.order_history as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.order_items as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.orders as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.payments as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.price_settings as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.production_queue as permissive for all to authenticated using (true) with check (true);
create policy a1_authenticated_all on public.salary_records as permissive for all to authenticated using (true) with check (true);

commit;

select count(*) as qoidalar from pg_policies where schemaname = 'public'
  and tablename in ('orders', 'order_items', 'order_history', 'order_counters', 'price_settings', 'agency_settings', 'employees',
                    'clients', 'expenses', 'payments', 'daily_billings', 'attendance', 'salary_records', 'production_queue',
                    'client_reminders', 'client_hashtag_aliases', 'notifications'); -- 55 bo'lishi kerak
