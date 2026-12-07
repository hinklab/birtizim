-- IMPORTANT: Ishga tushirishdan oldin Supabase backup oling!
-- BookFactory: Order Stages, Tracking Code, Audit History & Secure RPC Migration
-- Date: 2026-10-03

BEGIN;

-- 1. Create pgcrypto extension if not exists
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Create order_stage enum safely
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_stage') THEN
    CREATE TYPE order_stage AS ENUM ('reception', 'design', 'print', 'cutting', 'ready', 'delivered', 'cancelled');
  END IF;
END $$;

-- 3. Helper function for unpredictable 8-character random tracking code using gen_random_bytes
CREATE OR REPLACE FUNCTION generate_tracking_code()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes BYTEA;
  result TEXT;
  i INT;
  idx INT;
  exists_count INT;
BEGIN
  LOOP
    result := '';
    bytes := gen_random_bytes(8);
    FOR i IN 0..7 LOOP
      idx := (get_byte(bytes, i) % length(chars)) + 1;
      result := result || substr(chars, idx, 1);
    END LOOP;

    SELECT COUNT(*) INTO exists_count FROM orders WHERE tracking_code = result;
    IF exists_count = 0 THEN
      RETURN result;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- 4. Add tracking_code and stage columns to orders table if not exists (preserving existing status column)
ALTER TABLE orders 
ADD COLUMN IF NOT EXISTS tracking_code TEXT UNIQUE,
ADD COLUMN IF NOT EXISTS stage order_stage DEFAULT 'reception';

-- 5. Set default generator for tracking_code
ALTER TABLE orders ALTER COLUMN tracking_code SET DEFAULT generate_tracking_code();

-- 6. Populate tracking_code for existing orders missing one (idempotent)
UPDATE orders 
SET tracking_code = generate_tracking_code()
WHERE tracking_code IS NULL;

-- 7. Idempotent backfill from existing legacy status column to stage enum
UPDATE orders SET stage = CASE 
  WHEN status IN ('new') THEN 'reception'::order_stage
  WHEN status IN ('design', 'approval') THEN 'design'::order_stage
  WHEN status IN ('printing') THEN 'print'::order_stage
  WHEN status IN ('finishing') THEN 'cutting'::order_stage
  WHEN status IN ('ready', 'delivering') THEN 'ready'::order_stage
  WHEN status IN ('archived') THEN 'delivered'::order_stage
  WHEN status IN ('cancelled') THEN 'cancelled'::order_stage
  ELSE 'reception'::order_stage
END
WHERE stage IS NULL OR tracking_code IS NOT NULL AND stage = 'reception' AND status IS NOT NULL AND status != 'new';

-- 8. Create order_stage_history table
CREATE TABLE IF NOT EXISTS order_stage_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  stage order_stage NOT NULL,
  changed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  changed_by TEXT NOT NULL DEFAULT 'system'
);

-- 9. Enable RLS on order_stage_history and forbid public/anon access
ALTER TABLE order_stage_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'order_stage_history' AND policyname = 'allow_authenticated_order_stage_history'
  ) THEN
    CREATE POLICY "allow_authenticated_order_stage_history"
      ON order_stage_history
      FOR SELECT
      TO authenticated
      USING (true);
  END IF;
END $$;

-- 10. Secure Atomic RPC Function for advanceOrder (Protected with search_path, transition rules, legacy mapping, and service_role grant)
CREATE OR REPLACE FUNCTION advance_order_stage(
  p_order_id UUID,
  p_expected_stage order_stage,
  p_to_stage order_stage,
  p_changed_by TEXT,
  p_is_admin BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_stage order_stage;
  v_legacy_status TEXT;
  v_curr_idx INT;
  v_to_idx INT;
  v_updated_rows INT;
BEGIN
  -- Fetch current stage
  SELECT stage INTO v_current_stage FROM orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Buyurtma topilmadi');
  END IF;

  -- Verify expected stage to prevent race conditions
  IF v_current_stage IS DISTINCT FROM p_expected_stage THEN
    RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Parallel o''zgarish aniqlandi. Sahifani yangilang.');
  END IF;

  -- Validate transition rules in SQL
  IF p_to_stage = 'cancelled'::order_stage THEN
    IF NOT p_is_admin THEN
      RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Buyurtmani bekor qilish faqat Admin uchun ruxsat etilgan.');
    END IF;
  ELSE
    v_curr_idx := CASE v_current_stage
      WHEN 'reception'::order_stage THEN 1
      WHEN 'design'::order_stage THEN 2
      WHEN 'print'::order_stage THEN 3
      WHEN 'cutting'::order_stage THEN 4
      WHEN 'ready'::order_stage THEN 5
      WHEN 'delivered'::order_stage THEN 6
      ELSE 0
    END;

    v_to_idx := CASE p_to_stage
      WHEN 'reception'::order_stage THEN 1
      WHEN 'design'::order_stage THEN 2
      WHEN 'print'::order_stage THEN 3
      WHEN 'cutting'::order_stage THEN 4
      WHEN 'ready'::order_stage THEN 5
      WHEN 'delivered'::order_stage THEN 6
      ELSE 0
    END;

    IF v_curr_idx = 0 OR v_to_idx = 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Noma''lum bosqich holati');
    END IF;

    IF v_to_idx = v_curr_idx + 1 THEN
      -- Valid 1-step forward transition
      NULL;
    ELSIF v_to_idx = v_curr_idx - 1 THEN
      -- 1-step backward transition: ONLY for Admin
      IF NOT p_is_admin THEN
        RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Bosqichni orqaga qaytarish faqat Admin uchun ruxsat etilgan.');
      END IF;
    ELSE
      RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Noto''g''ri bosqich o''tishi. Ketma-ketlik buzildi.');
    END IF;
  END IF;

  -- Calculate legacy status inside SQL
  v_legacy_status := CASE p_to_stage
    WHEN 'reception'::order_stage THEN 'new'
    WHEN 'design'::order_stage THEN 'design'
    WHEN 'print'::order_stage THEN 'printing'
    WHEN 'cutting'::order_stage THEN 'finishing'
    WHEN 'ready'::order_stage THEN 'ready'
    WHEN 'delivered'::order_stage THEN 'archived'
    WHEN 'cancelled'::order_stage THEN 'cancelled'
    ELSE 'new'
  END;

  -- Atomic UPDATE
  UPDATE orders
  SET 
    stage = p_to_stage,
    status = v_legacy_status,
    updated_at = NOW()
  WHERE id = p_order_id AND stage = v_current_stage;

  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;

  IF v_updated_rows = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Tranzaksiya davomida stage o''zgardi. Sahifani yangilang.');
  END IF;

  -- Audit history insert
  INSERT INTO order_stage_history (order_id, stage, changed_at, changed_by)
  VALUES (p_order_id, p_to_stage, NOW(), p_changed_by);

  RETURN jsonb_build_object('success', true, 'previous_stage', v_current_stage, 'new_stage', p_to_stage);
END;
$$;

-- Security Hardening: Revoke execution from public/anon/authenticated and grant strictly to service_role
REVOKE ALL ON FUNCTION advance_order_stage(UUID, order_stage, order_stage, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION advance_order_stage(UUID, order_stage, order_stage, TEXT, BOOLEAN) TO service_role;

-- 11. Safe Realtime activation checking pg_publication_tables
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE orders;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'order_stage_history'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE order_stage_history;
  END IF;
END $$;

COMMIT;
