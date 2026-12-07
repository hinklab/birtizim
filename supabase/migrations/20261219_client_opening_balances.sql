-- Mijozlarning boshlang'ich qoldig'i (oldingi oylardan qolgan qarz yoki bizdagi puli) — 2026-12-01. Faqat QO'SHADI.
-- Tizim 2026-11-20 dan ishlaydi; undan oldingi qarzlar buyurtma sifatida yo'q. Ular soxta buyurtma emas, shu jadvalga yoziladi.
--  • amount > 0 — mijozning bizga qarzi;  amount < 0 — mijozning bizdagi puli (avans)
--  • Qarzli qoldiqqa kirim taqsimlanadi (payments.opening_balance_id) — xuddi buyurtmaga taqsimlagandek
--  • Qoldiq = amount − unga taqsimlangan to'lovlar
-- O'qish/yozish faqat server (service role) orqali: RLS yoqilgan, policy yo'q.

create table if not exists public.client_opening_balances (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  amount numeric(14,2) not null check (amount <> 0),
  as_of date not null,
  note text not null check (char_length(trim(note)) between 1 and 500),
  created_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists client_opening_balances_client_idx on public.client_opening_balances (client_id);
alter table public.client_opening_balances enable row level security;

alter table public.payments add column if not exists opening_balance_id uuid references public.client_opening_balances(id) on delete cascade;
create index if not exists payments_opening_idx on public.payments (opening_balance_id) where opening_balance_id is not null;

-- Kirimni saqlash: endi taqsimot qatori buyurtmaga ({"order_id"}) yoki boshlang'ich qoldiqqa ({"opening_id"}) bo'ladi.
create or replace function public.finance_save_income(
  p_id uuid, p_client_id uuid, p_amount numeric, p_method text, p_date date,
  p_description text, p_allocations jsonb, p_added_by uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare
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

  if v_id is null then
    insert into public.expenses (category, amount, description, date, added_by, client_id, created_at)
    values (v_cat, abs(p_amount), trim(p_description), p_date, p_added_by, p_client_id, now())
    returning id into v_id;
  else
    update public.expenses set category = v_cat, amount = abs(p_amount), description = trim(p_description),
      date = p_date, client_id = p_client_id
    where id = v_id;
    if not found then raise exception 'Kirim topilmadi'; end if;
    delete from public.payments where expense_id = v_id;
  end if;

  for v_alloc in select * from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) loop
    v_amt := (v_alloc->>'amount')::numeric;
    if v_amt is null or v_amt <= 0 then continue; end if;
    if p_client_id is null then raise exception 'Buyurtmaga taqsimlaş uçun mijozni tanlang'; end if;

    if v_alloc ? 'opening_id' then
      select id, client_id, amount into v_ob
        from public.client_opening_balances where id = (v_alloc->>'opening_id')::uuid for update;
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
        from public.orders where id = (v_alloc->>'order_id')::uuid for update;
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
revoke all on function public.finance_save_income(uuid, uuid, numeric, text, date, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.finance_save_income(uuid, uuid, numeric, text, date, text, jsonb, uuid) to service_role;
