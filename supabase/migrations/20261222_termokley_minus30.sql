-- Termokley stavkasi 30% kamaytirildi (egasi, 2026-12-04): tayyorlash 6,7 → 4,69; bir nusxaga
-- ≤250 bet 1,073 → 0,751, ≤400 bet 1,339 → 0,937, 400+ bet 1,741 → 1,219.
-- 30.11 (Toşkent 00:00) dan beri termokley yozuvlari ham qayta hisoblandi — 82 ta, 1 184,35 → 829,02 ball
-- (ORD-180: 60,35 → 42,24). Service key skripti orqali bajarilgan; natija kpi_points() bilan tekshirilgan.
update public.kpi_rates set
  setup_points = 4.69,
  per_copy = 0.937,
  tiers = '[{"upto":250,"rate":0.751},{"upto":400,"rate":0.937},{"upto":null,"rate":1.219}]'::jsonb,
  updated_at = now()
where track = 'termokley';

update public.work_logs w set
  points = round(public.kpi_points(coalesce(w.rate_key, w.track), w.quantity, w.pages) * w.share, 2)
where w.track = 'termokley'
  and w.voided_at is null
  and w.points > 0
  and w.confirmed_at >= '2026-11-29T19:00:00Z';
