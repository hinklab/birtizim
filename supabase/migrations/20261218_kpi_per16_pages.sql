-- KPI: "Har 16 betga" (Bosma PDF, Tikish) — betlar YAXLITLANMAYDI, ball betga proporsional (2026-12-02, egasi).
-- Oldin 4 betlik varaq ham 16 bet deb hisoblanardi: ORD-138 (4 bet × 1000 nusxa) = 6 + 1000 × 0,084 = 90 ball edi, endi 27.
-- Ulush: bet / 16 (4 bet = 0,25; 16 bet = 1; 131 bet = 8,1875).
create or replace function public.kpi_points(p_track text, p_qty integer, p_pages integer)
returns numeric language sql stable as $$
  select coalesce((
    select r.setup_points + greatest(coalesce(p_qty, 1), 1) * (
      case r.mode
        when 'per16' then r.per_copy * (greatest(coalesce(p_pages, 16), 1) / 16.0)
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

-- Egasi qarori: noyabr (29.11 gacha) o'zgarmaydi, 30.11 dan — yangi hisob. Ball 0 bo'lganlar (tashqi muqova) tegilmaydi.
update public.work_logs w set
  points = round(public.kpi_points(w.track, w.quantity, w.pages) * w.share, 2)
where w.track in (select track from public.kpi_rates where mode = 'per16')
  and w.voided_at is null
  and w.points > 0
  and w.confirmed_at >= '2026-11-29T19:00:00Z';
