-- Shoshilinch buyurtmalar uchun aniq soat (Toshkent vaqti). Sana — orders.deadline (date), soat — deadline_time.
-- Buyurtma formasida kalendardan "qizil" (shoshilinch) kun tanlansa soat majburiy; bugungi shunday buyurtmalar
-- Kanban yuqorisidagi xabar panelida muddatgacha qolgan vaqt bilan aylanadi.
alter table public.orders add column if not exists deadline_time time;
