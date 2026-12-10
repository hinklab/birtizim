-- Buyurtma yo'nalishi umumiy (2026-12-10): orders.line 'factory' → 'main' (CRM'dagi 06_crm_main_line.sql kabi).
-- Asosiy yo'nalish nomi (masalan «Zavod») endi kompaniya sozlamasida: crm_settings 'company' → mainLineName.
-- Tartib: A → kod deploy → B (ish to'xtamaydi).

-- ===== A: ikkala qiymat ham vaqtincha ruxsat, standart 'main' =====
alter table public.orders drop constraint if exists orders_line_check;
alter table public.orders add constraint orders_line_check check (line in ('factory', 'main', 'uv'));
alter table public.orders alter column line set default 'main';

-- ===== B (deploydan keyin): eski qiymatlar 'main' ga, faqat yangi qiymatlar =====
-- update public.orders set line = 'main' where line = 'factory';
-- alter table public.orders drop constraint orders_line_check;
-- alter table public.orders add constraint orders_line_check check (line in ('main', 'uv'));
-- BF: asosiy yo'nalish nomi «Zavod»
-- update public.crm_settings set value = jsonb_set(value, '{mainLineName}', '"Zavod"')
--   where company_id = 'e6635dce-9ae5-4876-9e8c-017befcb16bf' and key = 'company';
