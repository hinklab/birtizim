-- Moliya 1-bosqich: kirim (to'lov) mijozga va buyurtmalarga bog'lanadi; buyurtma qarzi o'zi hisoblanadi.
-- Faqat QO'SHADI: expenses.client_id, payments.expense_id, 2 funksiya, 1 trigger. Mavjud ma'lumot o'zgarmaydi.
--
--  • expenses — kassa daftari (kirim/chiqim), avvalgidek. Kirimga endi mijoz biriktiriladi (client_id).
--  • payments — kirimning buyurtmalarga taqsimoti: har qator = "shu kirimdan shu buyurtmaga shuncha".
--    Kirim o'chirilsa — taqsimoti ham o'chadi (cascade) va buyurtma qarzi qaytadi.
--  • Buyurtma: remaining_amount = total_amount − to'langan; to'liq to'lansa remaining_paid = true (trigger).

alter table public.expenses add column if not exists client_id uuid references public.clients(id) on delete set null;
create index if not exists expenses_client_idx on public.expenses (client_id) where client_id is not null;

alter table public.payments add column if not exists expense_id uuid references public.expenses(id) on delete cascade;
create index if not exists payments_expense_idx on public.payments (expense_id);
create index if not exists payments_order_idx on public.payments (order_id);

-- Buyurtmaning to'langan summasi va qarzini qayta hisoblash
create or replace function public.orders_recalc_paid(p_order uuid)
returns void language sql as $$
  update public.orders o set
    prepayment_amount = p.paid,
    remaining_amount = greatest(coalesce(o.total_amount, 0) - p.paid, 0),
    remaining_paid = coalesce(o.total_amount, 0) > 0 and p.paid >= o.total_amount,
    updated_at = now()
  from (select coalesce(sum(amount), 0) as paid from public.payments where order_id = p_order) p
  where o.id = p_order
$$;

create or replace function public.payments_recalc_order()
returns trigger language plpgsql as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.order_id is not null then
    perform public.orders_recalc_paid(old.order_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.order_id is not null
     and (tg_op = 'INSERT' or new.order_id is distinct from old.order_id or new.amount is distinct from old.amount) then
    perform public.orders_recalc_paid(new.order_id);
  end if;
  return null;
end $$;
drop trigger if exists payments_recalc_order on public.payments;
create trigger payments_recalc_order after insert or update or delete on public.payments
  for each row execute function public.payments_recalc_order();

-- Kirimni saqlash (yangi yoki tahrir) — hammasi BITTA tranzaksiyada.
-- p_allocations: [{"order_id": "...", "amount": 150000}, ...]
create or replace function public.finance_save_income(
  p_id uuid, p_client_id uuid, p_amount numeric, p_method text, p_date date,
  p_description text, p_allocations jsonb, p_added_by uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := p_id;
  v_alloc jsonb;
  v_order record;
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
    -- eski taqsimot olib tashlanadi (trigger buyurtmalar qarzini qaytaradi), keyin yangisi yoziladi
    delete from public.payments where expense_id = v_id;
  end if;

  for v_alloc in select * from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) loop
    v_amt := (v_alloc->>'amount')::numeric;
    if v_amt is null or v_amt <= 0 then continue; end if;
    if p_client_id is null then raise exception 'Buyurtmaga taqsimlaş uçun mijozni tanlang'; end if;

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
    v_sum := v_sum + v_amt;
  end loop;

  if v_sum > abs(p_amount) then raise exception 'Taqsimlangan summa kirimdan köp'; end if;
  return v_id;
end $$;
revoke all on function public.finance_save_income(uuid, uuid, numeric, text, date, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.finance_save_income(uuid, uuid, numeric, text, date, text, jsonb, uuid) to service_role;
