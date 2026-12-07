-- KPI: qirqiş uçun yangi hisob rejimi "Har 100 betga + yupqa ×20" (per100thin) — 2026-12-03, egasi.
-- Ichki pul, varaqa kabi yupqa buyumni köp nusxada qirqiş kitobga qaraganda ancha oğir, lekin per100 da juda kam ball
-- berardi (2 bet × 1000 nusxa = 1 + 0,067 × 20 = 2,3). Endi per100 ustiga yupqalik koeffitsienti:
--   ≤4 bet — ×20 (×10 kam deyildi); ≥100 bet — ×1 (kitob odatdagidek); oraliği logarifmik (8 bet ≈ ×10,5, 16 ≈ ×5,5, 32 ≈ ×2,9, 50 ≈ ×1,9).
--   Misol: 2 bet × 1000 → 1 + 0,067 × 20 × 20 = 27,8;  200 bet × 15 → 3,0 (özgarmaydi).
-- Brauzerdagi nusxasi: lib/kpi/points.ts (thinFactor, kpiPoints) — ikkalasi bir xil bölişi şart.
-- Faqat yangi yozuvlarga ta'sir qiladi (eski work_logs qayta hisoblanmaydi).

create or replace function public.kpi_thin_factor(p_pages integer)
returns numeric language sql immutable as $$
  select case
    when greatest(coalesce(p_pages, 100), 1) <= 4 then 20::numeric
    when greatest(coalesce(p_pages, 100), 1) >= 100 then 1::numeric
    else power(20::numeric, 1 - ln(greatest(coalesce(p_pages, 100), 1) / 4.0) / ln(25.0))
  end
$$;

alter table public.kpi_rates drop constraint if exists kpi_rates_mode_check;
alter table public.kpi_rates add constraint kpi_rates_mode_check check (mode in ('flat', 'per16', 'per100', 'per100thin', 'tiers'));

create or replace function public.kpi_points(p_track text, p_qty integer, p_pages integer)
returns numeric language sql stable as $$
  select coalesce((
    select r.setup_points + greatest(coalesce(p_qty, 1), 1) * (
      case r.mode
        when 'per16' then r.per_copy * (greatest(coalesce(p_pages, 16), 1) / 16.0)
        when 'per100' then r.per_copy * (greatest(coalesce(p_pages, 100), 1) / 100.0)
        when 'per100thin' then r.per_copy * (greatest(coalesce(p_pages, 100), 1) / 100.0) * public.kpi_thin_factor(p_pages)
        when 'tiers' then coalesce((
          select (t->>'rate')::numeric
          from jsonb_array_elements(coalesce(r.tiers, '[]'::jsonb)) t
          where t->>'upto' is null or coalesce(p_pages, 0) <= (t->>'upto')::integer
          order by coalesce((t->>'upto')::integer, 2147483647)
          limit 1
        ), r.per_copy)
        else r.per_copy
      end)
    from public.kpi_rates r where r.track = p_track
  ), 0)
$$;

-- 1-qirqiş va 2-qirqiş (qadoqlaş — pastda, keyinroq qöşildi)
update public.kpi_rates set mode = 'per100thin', updated_at = now() where track in ('rezka1', 'rezka');

-- Egasi qarori (2026-12-03): 30.11 dan (joriy hafta) beri qirqiş yozuvlari ham yangi hisob bilan — 63 ta, 107,7 → 163,4 ball.
-- (SQL Editor'da alohida bajarilgan)
update public.work_logs w set
  points = round(public.kpi_points(coalesce(w.rate_key, w.track), w.quantity, w.pages) * w.share, 2)
where w.track in ('rezka1', 'rezka')
  and w.voided_at is null
  and w.points > 0
  and w.confirmed_at >= '2026-11-29T19:00:00Z';

-- Egasi qarori (2026-12-03): Qadoqlaş ham shu rejimda; 30.11 dan qayta hisob — 48 ta, 153,6 → 236,5 ball
-- (ORD-138: 6 → 82). SQL Editor'da bajarilgan.
update public.kpi_rates set mode = 'per100thin', updated_at = now() where track = 'qadoqlash';
update public.work_logs w set
  points = round(public.kpi_points(coalesce(w.rate_key, w.track), w.quantity, w.pages) * w.share, 2)
where w.track = 'qadoqlash'
  and w.voided_at is null
  and w.points > 0
  and w.confirmed_at >= '2026-11-29T19:00:00Z';
