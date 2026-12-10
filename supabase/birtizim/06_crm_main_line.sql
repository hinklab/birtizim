-- CRM ichki nomlari umumiy (2026-12-10): leads.line 'factory' → 'main'; leads.request kalitlari
-- book_type/copies/format → product/qty/details. Buyurtmalar (orders.line) TEGILMAYDI — bu MES, alohida ish.
-- Ikki qism: A — kod deployidan OLDIN (eski va yangi kod ikkalasi ham ishlaydi), B — deploydan KEYIN.

-- ===================== A. Deploydan oldin =====================
begin;
-- Ikkala qiymat ham vaqtincha ruxsat: eski kod 'factory', yangi kod 'main' yozadi
alter table public.leads drop constraint if exists leads_line_check;
alter table public.leads add constraint leads_line_check check (line in ('factory', 'main', 'uv'));
alter table public.leads alter column line set default 'main';

-- O'qish qoidalari: "asosiy" = UV emas (qiymat nomiga bog'liq emas)
drop policy if exists leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated
  using (
    is_admin_user()
    or (line = 'uv' and is_uv_user())
    or (line <> 'uv' and not is_uv_user() and (assigned_to = current_employee_id() or assigned_to is null))
  );
drop policy if exists lead_events_read on public.lead_events;
create policy lead_events_read on public.lead_events for select to authenticated
  using (exists (
    select 1 from public.leads l where l.id = lead_id and (
      is_admin_user()
      or (l.line = 'uv' and is_uv_user())
      or (l.line <> 'uv' and not is_uv_user() and (l.assigned_to = current_employee_id() or l.assigned_to is null))
    )
  ));
commit;

-- ===================== B. Deploydan keyin =====================
begin;
update public.leads set line = 'main' where line = 'factory';

-- Eski kalitlar → yangi; lidda yangi kalit allaqachon bo'lsa — o'sha qoladi (o'ng tomon ustun)
update public.leads
set request = jsonb_strip_nulls(jsonb_build_object(
      'product', request->'book_type', 'qty', request->'copies', 'details', request->'format'))
  || (request - 'book_type' - 'copies' - 'format')
where request ?| array['book_type', 'copies', 'format'];

-- Lid maydonlari sozlamasi (Sozlamalar → CRM nazorati) — kalit nomlari
update public.crm_settings s
set value = jsonb_set(s.value, '{fields}', (
  select coalesce(jsonb_agg(
    case f->>'key'
      when 'book_type' then jsonb_set(f, '{key}', '"product"')
      when 'copies'    then jsonb_set(f, '{key}', '"qty"')
      when 'format'    then jsonb_set(f, '{key}', '"details"')
      else f end
    order by ord), '[]'::jsonb)
  from jsonb_array_elements(s.value->'fields') with ordinality as t(f, ord)))
where s.key = 'lead_form' and jsonb_typeof(s.value->'fields') = 'array';

alter table public.leads drop constraint if exists leads_line_check;
alter table public.leads add constraint leads_line_check check (line in ('main', 'uv'));
commit;
