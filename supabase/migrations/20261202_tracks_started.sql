-- Ish jarayonda: pechatnik faylni (PDF / CDR) yuklab olganda — ish "bosilmoqda" bo'ladi (Telegramdagi ❤️ reaksiyasi o'rniga).
-- { "<ish>": { "by": employee_id, "name": "...", "at": "..." } }. "Bajarildi", qaytarish yoki muammoda — o'chiriladi.
alter table public.orders add column if not exists tracks_started jsonb not null default '{}'::jsonb;
