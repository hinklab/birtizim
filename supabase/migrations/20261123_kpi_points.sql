-- KPI 2-qadam: jarayonlar bo'yicha ball jadvali va "Tayyor"da tasdiqlash.
-- Faqat QO'SHADI: yangi jadval, work_logs'ga 3 ustun, 2 funksiya, 2 trigger. Mavjud ma'lumot o'chirilmaydi.
--
-- Ball = Tayyorlash balli + (1 nusxa balli × nusxa soni), keyin ishtirokchi ulushiga ko'paytiriladi.
-- 1 nusxa balli: 'flat' — qat'iy; 'per16' — har 16 betga; 'tiers' — qalinlik pog'onasi (sahifa soni bo'yicha).
-- Ball "Bajarildi" bosilgan paytdagi jadval bo'yicha qotiriladi — keyin jadval o'zgarsa, eski ish o'zgarmaydi.

create table if not exists public.kpi_rates (
  track text primary key,
  label text not null,
  setup_points numeric(8,2) not null default 0 check (setup_points >= 0),
  per_copy numeric(8,3) not null default 0 check (per_copy >= 0),
  mode text not null default 'flat' check (mode in ('flat', 'per16', 'tiers')),
  -- mode = 'tiers': [{"upto": 250, "rate": 0.8}, {"upto": 400, "rate": 1.0}, {"upto": null, "rate": 1.3}]
  tiers jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.employees(id) on delete set null
);
alter table public.kpi_rates enable row level security;

-- Boshlang'ich taxmin (rejadagi jadval). Keyin Sozlamalar → KPI'da o'lchab to'g'rilanadi
insert into public.kpi_rates (track, label, setup_points, per_copy, mode, tiers) values
  ('tikish',      'Tikiş',       5, 0.15, 'per16', null),
  ('termokley',   'Termokley',   5, 1.0,  'tiers', '[{"upto":250,"rate":0.8},{"upto":400,"rate":1.0},{"upto":null,"rate":1.3}]'),
  ('prujina',     'Prujina',     4, 1.3,  'tiers', '[{"upto":250,"rate":1.0},{"upto":400,"rate":1.3},{"upto":null,"rate":1.6}]'),
  ('laminatsiya', 'Laminatsiya', 5, 0.3,  'flat',  null),
  ('rezka',       'Qirqiş',      3, 0.2,  'flat',  null),
  ('qadoqlash',   'Qadoqlaş',    2, 0.1,  'flat',  null)
on conflict (track) do nothing;

alter table public.work_logs add column if not exists points numeric(10,2);
alter table public.work_logs add column if not exists rate_snapshot jsonb;
alter table public.work_logs add column if not exists confirmed_at timestamptz;
create index if not exists work_logs_confirmed_idx on public.work_logs (confirmed_at) where voided_at is null;

-- Bitta ish (ulushsiz) uchun ball
create or replace function public.kpi_points(p_track text, p_qty integer, p_pages integer)
returns numeric language sql stable as $$
  select coalesce((
    select r.setup_points + greatest(coalesce(p_qty, 1), 1) * (
      case r.mode
        when 'per16' then r.per_copy * ceil(greatest(coalesce(p_pages, 16), 1) / 16.0)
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

-- "Bajarildi" yozuvi qo'shilganda ball shu paytdagi jadval bo'yicha hisoblanadi
create or replace function public.work_logs_set_points()
returns trigger language plpgsql as $$
begin
  if new.points is null then
    new.points := round(public.kpi_points(new.track, new.quantity, new.pages) * new.share, 2);
    new.rate_snapshot := (select to_jsonb(r) - 'updated_by' - 'updated_at' from public.kpi_rates r where r.track = new.track);
  end if;
  return new;
end $$;
drop trigger if exists work_logs_points on public.work_logs;
create trigger work_logs_points before insert on public.work_logs
  for each row execute function public.work_logs_set_points();

-- Buyurtma "Tayyor"ga o'tganda — shu buyurtmadagi bekor qilinmagan ballar tasdiqlanadi
create or replace function public.orders_confirm_kpi()
returns trigger language plpgsql as $$
begin
  if new.stage = 'ready' and old.stage is distinct from 'ready' then
    update public.work_logs set confirmed_at = now()
      where order_id = new.id and voided_at is null and confirmed_at is null;
  end if;
  return new;
end $$;
drop trigger if exists orders_confirm_kpi on public.orders;
create trigger orders_confirm_kpi after update of stage on public.orders
  for each row execute function public.orders_confirm_kpi();

-- 1-qadamda yig'ilgan yozuvlarga ham ball qo'yiladi; buyurtmasi allaqachon "Tayyor"dan o'tganlari tasdiqlanadi
update public.work_logs w set
  points = round(public.kpi_points(w.track, w.quantity, w.pages) * w.share, 2),
  rate_snapshot = (select to_jsonb(r) - 'updated_by' - 'updated_at' from public.kpi_rates r where r.track = w.track)
where w.points is null;
update public.work_logs w set confirmed_at = now()
from public.orders o
where o.id = w.order_id and w.voided_at is null and w.confirmed_at is null and o.stage in ('ready', 'delivered');
