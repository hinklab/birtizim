-- CRM: "Buyurtma berdi" bosqichi (won) — sotuv yopilgan lidlar taxtada alohida ustunda turadi.
-- Oldin "yutildi" faqat result = 'won' + arxiv edi (ustun emas) va faqat ERP buyurtmasi orqali qo'yilardi.
-- Endi stage = 'won' ham bo'ladi; result = 'won' u bilan birga yoziladi (takroriy murojaat qoidalari shunga qaraydi).

begin;

-- stage tekshiruvi (nomi bazada farq qilishi mumkin — ta'rifidan topiladi)
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.leads'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%in_progress%'
  loop
    execute format('alter table public.leads drop constraint %I', c);
  end loop;
end $$;

alter table public.leads add constraint leads_stage_check
  check (stage in ('new', 'no_answer', 'thinking', 'in_progress', 'won', 'lost'));

commit;

select pg_get_constraintdef(oid) as stage_tekshiruvi from pg_constraint where conname = 'leads_stage_check';
