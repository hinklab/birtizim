-- Server roli (tenant_server) extensions sxemasidagi funksiyalarni ko'rsin (2026-12-09).
-- Sabab: buyurtma yaratilganda tracking_code ustunining standart qiymati generate_tracking_code() →
-- gen_random_bytes() (pgcrypto, extensions sxemasida). tenant_server'da bu sxemaga ruxsat yo'q edi →
-- "function gen_random_bytes(integer) does not exist" va buyurtma yaratilmasdi.
-- Qayta ishga tushirsa bo'ladi.

grant usage on schema extensions to tenant_server;

-- Funksiyaning o'zi ham sxemani aniq bilsin (search_path qaysi rol chaqirishiga bog'liq bo'lmasin)
alter function public.generate_tracking_code() set search_path = public, extensions;

-- Tekshirish (tenant_server bilan /rest/v1/rpc/generate_tracking_code → 8 belgili kod qaytishi kerak)
