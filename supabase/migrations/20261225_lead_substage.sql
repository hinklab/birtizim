-- CRM: kompaniya o'zi qo'shadigan bosqichlar ("Taklif yuborildi", "Shartnoma", "To'lov kutilmoqda" ...).
-- Lidning asosiy bosqichi (leads.stage) o'zgarmaydi — barcha qoidalar (urinish, sabab, muddat, hisobot) unga bog'langan.
-- Qo'shimcha bosqich shu ustunda saqlanadi: kalit crm_settings 'stages' → custom[].key bilan mos keladi.
-- Kalit sozlamadan o'chirilsa — lid o'z asosiy bosqichi ustunida ko'rinadi (ma'lumot ko'chirish shart emas).
alter table public.leads add column if not exists substage text;
create index if not exists leads_substage_idx on public.leads (substage) where substage is not null;
