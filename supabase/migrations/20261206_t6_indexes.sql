-- T6 (2026-11-26): tez-tez ishlatiladigan, lekin indekssiz ustunlar.
-- Faqat qo'shimcha indekslar — ma'lumot o'zgarmaydi. Bekor qilish: har birini `drop index if exists <nom>`.

-- Kanban so'rovi har buyurtmaga order_items va eng oxirgi "muammo" izohini (order_history) biriktiradi
create index if not exists order_items_order_id_idx on public.order_items (order_id);
create index if not exists order_history_order_id_created_idx on public.order_history (order_id, created_at desc);
create index if not exists order_stage_history_order_id_idx on public.order_stage_history (order_id);

-- Kanban: faol bosqichlar, yangisi tepada; Mijozlar/Moliya: mijoz bo'yicha buyurtmalar
create index if not exists orders_stage_created_idx on public.orders (stage, created_at desc);
create index if not exists orders_client_id_idx on public.orders (client_id);

-- Har so'rovda joriy xodimni topish (getCurrentUser, getFileActor, current_employee_id())
create index if not exists employees_auth_user_id_idx on public.employees (auth_user_id);

-- Moliya: kirim-chiqim ro'yxati sanasi bo'yicha
create index if not exists expenses_created_at_idx on public.expenses (created_at desc);
