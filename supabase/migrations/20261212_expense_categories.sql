-- Moliya: chiqim kategoriyalari (topshiriq 2, 2026-11-30).
-- Faqat QO'SHADI: expenses.expense_category ustuni + indeks; eski chiqimlarga tavsifdan taxminiy kategoriya.
-- expenses.category — tegilmaydi (u kirim/chiqim va karta/naqdni saqlaydi).
-- Kalitlar ro'yxati: lib/finance/expenseCategories.ts. Orqaga qaytarish: update public.expenses set expense_category = null;

alter table public.expenses add column if not exists expense_category text;
create index if not exists expenses_expense_category_idx on public.expenses (expense_category) where expense_category is not null;

-- Eski chiqimlar (faqat kategoriyasi bo'sh va summasi manfiy). Tartib muhim: birinchi mos kelgan yoziladi.
with src as (
  select id, lower(coalesce(description, '')) as d
  from public.expenses
  where expense_category is null and amount < 0
), guessed as (
  select id, case
    when d ~ 'qarz (tölovi|to.lovi|tolovi)'                                         then 'debt'
    when d ~ '(qog|qoğ|material|kraska|bo.yoq|boyoq|toner|plyonka|plenka|karton|kley|prujina|skoba|laminat)' then 'material'
    when d ~ '(zapchast|zapçast|remont|ta.mir|tamir|usta|detal)'                    then 'zapchast'
    when d ~ '(avans|oylik|maosh|zarplata|bonus)'                                   then 'salary'
    when d ~ '(arenda|ijara)'                                                       then 'rent'
    when d ~ '(svet|elektr|gaz|internet|kommunal|suv puli|telefon)'                 then 'utility'
    when d ~ '(yandex|taksi|taxi|yo.l|yöl|benzin|dostavka|yetkaz|kuryer|pochta)'    then 'transport'
    when d ~ '(non|ovqat|oshxona|oşxona|choy|çoy|suv|shakar|obed|abed|abet|tushlik)' then 'food'
    when d ~ '(kansel|ruchka|ruçka|qalam|xo.jalik|xöjalik|tozalash|sovun|salfetka)' then 'office'
    when d ~ '(tashqi|taşqi|sex|seh)'                                               then 'outsource'
    when d ~ '(reklama|target|instagram|telegram|manychat|marketing|smm|banner)'    then 'marketing'
    when d ~ '(soliq|nalog|bank|komissiya|terminal)'                                then 'tax_bank'
    else 'other'
  end as cat
  from src
)
update public.expenses e set expense_category = g.cat
from guessed g where g.id = e.id;
