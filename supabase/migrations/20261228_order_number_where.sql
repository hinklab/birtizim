-- Buyurtma raqami: UPDATE'ga WHERE qo'shildi.
-- Yangi Supabase loyihalarida API orqali kelgan so'rovlarda WHERE'siz UPDATE taqiqlangan ("UPDATE requires a WHERE clause"),
-- shuning uchun birtizim bazasida buyurtma umuman yaratilmas edi. Jadvalda bitta qator — natija o'zgarmaydi.

create or replace function public.get_next_order_number()
returns text
language plpgsql
as $$
declare
  next_num int;
begin
  update order_counters
  set next_number = next_number + 1
  where true
  returning next_number - 1 into next_num;

  return 'ORD-' || lpad(next_num::text, 3, '0');
end;
$$;

select next_number as keyingi_raqam from public.order_counters;
