-- Qotish va sekin so'rovlar jurnali (2026-12-14, tezlik 4-bosqich). Faqat QO'SHADI — mavjud jadvallar o'zgarmaydi.
--
-- Brauzer (components/perf/PerfMonitor.tsx) quyidagilarni o'lchaydi va serverga yuboradi (/api/perf):
--   longtask — sahifa 200 ms dan uzoq qotdi (protsessor band);
--   input    — bosish yoki yozishga javob 400 ms dan kech keldi;
--   request  — so'rov 2 soniyadan uzoq davom etdi.
-- Har yozuvda: kim, qaysi sahifa, qancha, kompyuter quvvati. Maqsad — qotish kimda, qayerda va nimadan ekanini
-- taxmin bilan emas, raqam bilan bilish. Bir brauzer kuniga ko'pi bilan 60 ta yozuv yuboradi.

begin;

create table if not exists public.perf_events (
  id bigint generated always as identity primary key,
  company_id uuid not null default public.default_company_id() references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  employee_id uuid references public.employees(id) on delete set null,
  kind text not null check (kind in ('longtask', 'input', 'request')),
  page text not null,                 -- sahifa manzili (so'rov qatorisiz), masalan /leads
  duration_ms int not null,
  detail text,                        -- request: so'rov manzili; input: hodisa turi (click, keydown)
  device jsonb not null default '{}'::jsonb  -- { cores, memory, net, screen, ua }
);

create index if not exists perf_events_company_created_idx on public.perf_events (company_id, created_at desc);

-- Faqat server o'qiydi va yozadi (o'z kompaniyasi). Brauzerga to'g'ridan-to'g'ri ruxsat yo'q.
alter table public.perf_events enable row level security;
drop policy if exists tenant_all on public.perf_events;
create policy tenant_all on public.perf_events for all to tenant_server
  using (company_id = (select public.current_company_id()))
  with check (company_id = (select public.current_company_id()));

commit;

-- Tekshirish: select kind, count(*), round(avg(duration_ms)) from public.perf_events group by kind;
-- Tozalash:   delete from public.perf_events where created_at < now() - interval '30 days';
-- Qaytarish:  drop table public.perf_events;
