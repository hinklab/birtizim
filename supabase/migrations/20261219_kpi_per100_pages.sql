-- KPI: yangi hisob rejimi "Har 100 betga" (per100) — qirqish va qadoqlash (2026-12-02, egasi).
-- Oldin bu ishlar nusxa soniga to'g'ridan-to'g'ri ko'payardi: ORD-138 (4 betlik varaq × 1000) qadoqlash = 2 + 0,1 × 1000 = 102 ball.
-- Endi "nusxa" = nusxa × bet / 100 (kitob hajmi): ORD-138 → 2 + 0,1 × 40 = 6; 15 nusxa × 200 bet → 2 + 0,1 × 30 = 5.

alter table public.kpi_rates drop constraint if exists kpi_rates_mode_check;
alter table public.kpi_rates add constraint kpi_rates_mode_check check (mode in ('flat', 'per16', 'per100', 'tiers'));

create or replace function public.kpi_points(p_track text, p_qty integer, p_pages integer)
returns numeric language sql stable as $$
  select coalesce((
    select r.setup_points + greatest(coalesce(p_qty, 1), 1) * (
      case r.mode
        when 'per16' then r.per_copy * (greatest(coalesce(p_pages, 16), 1) / 16.0)
        when 'per100' then r.per_copy * (greatest(coalesce(p_pages, 100), 1) / 100.0)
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

update public.kpi_rates set mode = 'per100', updated_at = now() where track in ('rezka1', 'rezka', 'qadoqlash');

-- Egasi qarori: 30.11 dan beri yozuvlar yangi hisob bilan (noyabr 29 gacha — o'zgarmaydi)
update public.work_logs w set
  points = round(public.kpi_points(coalesce(w.rate_key, w.track), w.quantity, w.pages) * w.share, 2)
where w.track in ('rezka1', 'rezka', 'qadoqlash')
  and w.voided_at is null
  and w.points > 0
  and w.confirmed_at >= '2026-11-29T19:00:00Z';
