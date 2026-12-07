-- KPI: bosma ishlari ham ball oladi (Bosma PDF — ichki blok, Bosma Muqova).
-- Faqat QO'SHADI: kpi_rates'ga 2 qator. Mavjud stavka va ma'lumot o'zgarmaydi.
--  • pechat — har 16 betga: tayyorlash 5 + nusxa × ceil(bet/16) × 0.1  (208 bet, 10 nusxa → 18 ball)
--  • muqova — qat'iy:       tayyorlash 3 + nusxa × 0.1                  (10 nusxa → 4 ball)
-- Qiymatlarni Sozlamalar → KPI ballari'da o'zgartirish mumkin.

insert into public.kpi_rates (track, label, setup_points, per_copy, mode, tiers) values
  ('pechat', 'Bosma PDF (içki blok)', 5, 0.1, 'per16', null),
  ('muqova', 'Bosma Muqova',          3, 0.1, 'flat',  null)
on conflict (track) do nothing;
