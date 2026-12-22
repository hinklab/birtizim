-- Ombor: o'rtacha narx bekor qilingan kirimlarni hisobga olmaydi (2026-12-22, sinovda topildi).
-- Oldin bekor qilingan xarid (yoki kirim) narxi o'rtacha narxga qo'shilib qolardi: 5 000 list × 60 so'm bekor qilingan,
-- keyin 1 500 list × 64 so'm olingan bo'lsa — o'rtacha narx 64 emas, 60,9 chiqardi va qoldiq qiymati kam ko'rinardi.
-- Faqat ko'rinish (view) qayta yoziladi — jadvallar va ma'lumot o'zgarmaydi. Qoldiq (qty) hisobi avvalgidek.

create or replace view public.wms_stock with (security_invoker = true) as
with priced as (
  -- narxi yozilgan va bekor qilinmagan kirimlar
  select m.item_id, m.company_id, m.qty, m.unit_price
  from public.wms_moves m
  where m.kind = 'in' and m.unit_price is not null
    and not exists (select 1 from public.wms_moves r where r.reverses = m.id)
)
select
  m.item_id,
  m.company_id,
  sum(m.qty) as qty,
  (select case when sum(p.qty) > 0 then sum(p.qty * p.unit_price) / sum(p.qty) end
     from priced p where p.item_id = m.item_id) as avg_price,
  max(m.created_at) as last_move_at
from public.wms_moves m
group by m.item_id, m.company_id;

-- Tekshirish: select * from public.wms_stock limit 5;
-- Qaytarish:  14_wms.sql dagi wms_stock ta'rifini qayta ishga tushirish.
