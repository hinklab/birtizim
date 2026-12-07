-- T9 (2026-11-26): Mijozlar va Moliya sahifalari jonli yangilansin.
-- Bu sahifalar `orders` bilan birga `expenses` va `clients` ga ham obuna bo'ladi; ikkalasi realtime ro'yxatida
-- yo'qligi sababli butun obuna ishlamasdi (sahifalar boshqa kompyuterdagi o'zgarishni ko'rmasdi).
-- Ortiqcha qayta yuklash yo'q: brauzer `orders` hodisalaridan faqat pulga oidlarini oladi (lib/realtime/orderMoneyFilter.ts).
-- Bekor qilish: alter publication supabase_realtime drop table public.expenses, public.clients;
alter publication supabase_realtime add table public.expenses, public.clients;
