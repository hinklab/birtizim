-- BookFactory: kitob texnik ko'rsatkichi (lib/orders/bookSpec.ts).
-- Bitta buyurtmada bir nechta kitob bo'lishi mumkin: har bir kitob = order_items qatori,
-- uning texnik ko'rsatkichi order_items.spec da; fayllar order_files.order_item_id orqali o'z kitobiga bog'lanadi.
-- Date: 2026-11-19. Faqat qo'shimcha ustunlar, mavjud ma'lumotlarga tegmaydi.

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS spec JSONB;

COMMENT ON COLUMN order_items.spec IS
  'Kitob texnik ko''rsatkichi: title, pages, printer, bookType, format, paper, coverSource, coverPaper, lamination, binding, stitching, signature, stapleSide, creasing, readingSide, spineMm';

ALTER TABLE order_files
  ADD COLUMN IF NOT EXISTS order_item_id UUID REFERENCES order_items(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS order_files_order_item_id_idx ON order_files (order_item_id);
