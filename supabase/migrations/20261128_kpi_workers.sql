-- KPI: har bir ishni kimlar bajarishi mumkinligi ("Kim ishladi?" ro'yxati) va dizaynga ball.
-- Faqat QO'SHADI / kengaytiradi. Mavjud ball yozuvlari o'zgarmaydi.
--  • kpi_rates.workers — shu ishni bajaradigan xodimlar (bo'sh = hamma sex xodimlari: pechatnik va ishchi)
--  • work_logs.stage   — endi 'design' ham (Dizayn TY'da "Tayyor — bosmaga"ni bosgan dizaynerga ball)
--  • kpi_rates         — 'dizayn' stavkasi; 'pechat' / 'muqova' (oldingi so'rov ishga tushmagan bo'lsa)

insert into public.kpi_rates (track, label, setup_points, per_copy, mode, tiers) values
  ('dizayn', 'Dizayn (Tayyor — bosmaga)', 10, 0,   'flat',  null),
  ('pechat', 'Bosma PDF (içki blok)',      5, 0.1, 'per16', null),
  ('muqova', 'Bosma Muqova',               3, 0.1, 'flat',  null)
on conflict (track) do nothing;

alter table public.kpi_rates add column if not exists workers uuid[];

-- Boshlang'ich ro'yxatlar (Sozlamalar → KPI ballari'da o'zgartiriladi)
update public.kpi_rates set workers = array[
  '562f4e93-b1e1-42d2-a749-07c857240bb1',  -- Doniyor
  '3dd88ebd-adab-4a54-850b-fce5cd98f02e',  -- Toxir
  '8278018d-297f-4e73-a55f-2a060758bfa1'   -- Abduvali
]::uuid[] where track = 'pechat' and workers is null;
update public.kpi_rates set workers = array[
  '5de3702b-79b1-4338-90d8-8ddccb457a88',  -- Orif
  '562f4e93-b1e1-42d2-a749-07c857240bb1',  -- Doniyor
  'f8a83a96-6096-4551-914c-ef755a6c4875',  -- Muhammad
  '8278018d-297f-4e73-a55f-2a060758bfa1'   -- Abduvali
]::uuid[] where track = 'muqova' and workers is null;
update public.kpi_rates set workers = array[
  'f8a83a96-6096-4551-914c-ef755a6c4875',  -- Muhammad
  '3dd88ebd-adab-4a54-850b-fce5cd98f02e',  -- Toxir
  '562f4e93-b1e1-42d2-a749-07c857240bb1'   -- Doniyor
]::uuid[] where track = 'termokley' and workers is null;

alter table public.work_logs drop constraint if exists work_logs_stage_check;
alter table public.work_logs add constraint work_logs_stage_check check (stage in ('design', 'print', 'cutting'));
