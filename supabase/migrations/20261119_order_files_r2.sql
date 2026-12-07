-- IMPORTANT: Ishga tushirishdan oldin Supabase backup oling!
-- BookFactory: order_files — buyurtma fayllari Cloudflare R2 da saqlanadi,
-- bu jadval faqat metadata (qaysi buyurtma, tur, R2 kaliti, hajm, kim yukladi) saqlaydi.
-- Date: 2026-11-19

BEGIN;

CREATE TABLE IF NOT EXISTS order_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  -- pdf: ichki blok, cover: muqova, approval: mijoz tasdig'i, photo: tayyor mahsulot rasmi,
  -- design: dizayn manba fayllari, other: boshqa
  kind TEXT NOT NULL CHECK (kind IN ('pdf', 'cover', 'approval', 'photo', 'design', 'other')),
  r2_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  content_type TEXT,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  -- pending: yuklash boshlangan; uploaded: R2 da tasdiqlangan
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'uploaded')),
  -- multipart yuklash uchun R2 UploadId (yakunlangach NULL)
  multipart_upload_id TEXT,
  uploaded_by UUID,            -- auth.users.id
  uploaded_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  uploaded_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS order_files_order_id_idx
  ON order_files (order_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS order_files_pending_idx
  ON order_files (created_at)
  WHERE status = 'pending';

-- RLS: tizimga kirgan xodimlar ro'yxatni o'qiy oladi; yozish faqat server
-- (service_role) orqali /api/files route'lari bilan bo'ladi.
ALTER TABLE order_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "order_files_select_authenticated" ON order_files;
CREATE POLICY "order_files_select_authenticated"
  ON order_files
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL AND status = 'uploaded');

COMMIT;
