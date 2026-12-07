-- ⚠️ QAYTARIB BO'LMAYDI. Faqat DEPLOY KUNI, yangi tizim ishga tushgach va Telegram bot uzilgach ishga tushiring.
-- Oldin: Supabase → Database → Backups dan zaxira nusxa borligiga ishonch hosil qiling.
--
-- Nima qiladi:
--   * BARCHA buyurtmalarni o'chiradi (orders).
--     Ular bilan birga avtomatik (ON DELETE CASCADE) o'chadi: order_items, order_stage_history,
--     order_history, order_files (R2 dagi fayllar o'chmaydi — hozir ularda yozuv yo'q).
--     telegram_messages.linked_order_id va telegram_event_log.order_id NULL bo'ladi (tarix qoladi).
--   * Buyurtma raqamlashni qaytadan boshlaydi: keyingi buyurtma ORD-001.
-- Nimaga TEGMAYDI: mijozlar (clients), moliya (expenses, daily_billings), to'lovlar (payments),
--   xodimlar, sozlamalar.
--
-- 2026-11-19 holatiga: 257 buyurtma, 556 order_items, 994 order_stage_history, 9 order_history.

BEGIN;

-- Ishga tushirishdan oldin nechta o'chishini ko'rish uchun (natija Results'da chiqadi)
SELECT
  (SELECT count(*) FROM orders)              AS orders,
  (SELECT count(*) FROM order_items)         AS order_items,
  (SELECT count(*) FROM order_stage_history) AS order_stage_history,
  (SELECT count(*) FROM payments WHERE order_id IS NOT NULL) AS payments_linked_must_be_0;

-- payments.order_id ON DELETE CASCADE emas: bog'langan to'lov bo'lsa DELETE xato beradi va hech narsa o'chmaydi.
DELETE FROM orders;

UPDATE order_counters SET next_number = 1;

-- Ixtiyoriy (izohdan chiqarsangiz): mijozlar kartasidagi buyurtmalar sonini ham nolga tushirish.
-- UPDATE clients SET total_orders = 0, last_order_date = NULL;

COMMIT;
