-- Muqova kichik rasmi (Kanban kartasida ko'rsatish uchun): .cdr ichidagi thumbnail yoki PDF 1-sahifasi.
-- Brauzer muqova yuklanganda yasaydi va kind = 'preview' bilan saqlaydi.
ALTER TABLE order_files DROP CONSTRAINT IF EXISTS order_files_kind_check;
ALTER TABLE order_files ADD CONSTRAINT order_files_kind_check
  CHECK (kind IN ('pdf', 'cover', 'approval', 'photo', 'design', 'other', 'preview'));
