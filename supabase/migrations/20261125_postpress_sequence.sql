-- Bosmadan keyingi jarayon ketma-ketligi: 1-qirqiş va Begovka qo'shildi, "Qirqiş" endi 2-qirqiş.
-- Faqat QO'SHADI: kpi_rates'ga 3 qator, work_logs'ga rate_key ustuni, ball trigger'i rate_key'ni hisobga oladi.
--
-- Begovka ikki stavkada: avtomat (osonroq) va ruchnoy (qiyinroq). Ish jurnalida track = 'begovka',
-- rate_key = 'begovka_avtomat' yoki 'begovka_ruchnoy' (kitob texnik ko'rsatkichidan).

insert into public.kpi_rates (track, label, setup_points, per_copy, mode, tiers) values
  ('rezka1',          '1-qirqiş (A5, B5)',  3, 0.2, 'flat', null),
  ('begovka_avtomat', 'Begovka — avtomat',  2, 0.1, 'flat', null),
  ('begovka_ruchnoy', 'Begovka — ruchnoy',  3, 0.3, 'flat', null)
on conflict (track) do nothing;

update public.kpi_rates set label = '2-qirqiş' where track = 'rezka' and label = 'Qirqiş';

alter table public.work_logs add column if not exists rate_key text;

-- Ball: rate_key bo'lsa — o'sha stavka (masalan begovka_ruchnoy), bo'lmasa — ish nomi
create or replace function public.work_logs_set_points()
returns trigger language plpgsql as $$
declare
  v_key text := coalesce(new.rate_key, new.track);
begin
  if new.points is null then
    new.points := round(public.kpi_points(v_key, new.quantity, new.pages) * new.share, 2);
    new.rate_snapshot := (select to_jsonb(r) - 'updated_by' - 'updated_at' from public.kpi_rates r where r.track = v_key);
  end if;
  return new;
end $$;
