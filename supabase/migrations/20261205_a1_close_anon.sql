-- A1 (2026-11-26): bazani login qilmaganlar (anon kaliti) uchun yopish.
-- Login qilgan xodimlar (authenticated) hozirgidek ishlayveradi — ularning huquqlari o'zgarmaydi.
-- Server (service_role) RLS'ni chetlab o'tadi — API yo'llari, bot, cron ta'sirlanmaydi.
-- Orqaga qaytarish: D:\EduSystem\_backups\rls-A1-rollback-2026-11-26.sql

begin;

-- 1) RLS o'chiq bo'lgan jadvallar: RLS yoqiladi + login qilganlarga avvalgidek to'liq ruxsat
do $$
declare t text;
begin
  foreach t in array array['agency_settings','attendance','employees','expenses','order_counters','order_history',
                           'order_items','orders','payments','price_settings','production_queue','salary_records']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'a1_authenticated_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (true) with check (true)', 'a1_authenticated_all', t);
  end loop;
end $$;

-- 2) Hammaga ({public} = anon ham) ochiq policy'lar — faqat login qilganlarga
alter policy "allow_read_agency_settings" on public.agency_settings to authenticated;
alter policy "allow_write_agency_settings" on public.agency_settings to authenticated;
alter policy "admin_all_clients" on public.clients to authenticated;
alter policy "Allow public delete daily_billings" on public.daily_billings to authenticated;
alter policy "Allow public insert daily_billings" on public.daily_billings to authenticated;
alter policy "Allow public read daily_billings" on public.daily_billings to authenticated;
alter policy "Allow public update daily_billings" on public.daily_billings to authenticated;

-- 3) anon rolidan jadval huquqlarini olib qo'yish (ikkinchi qavat himoya) va kelajakdagi jadvallar uchun ham
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- 4) Buyurtma raqami hisoblagichini login'siz oshirib bo'lmasin
revoke execute on function public.get_next_order_number() from public, anon;
grant execute on function public.get_next_order_number() to authenticated, service_role;

commit;
