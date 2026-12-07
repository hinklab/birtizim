-- IMPORTANT: Ishga tushirishdan oldin Supabase backup oling!
-- BookFactory: Kanban v2 — yangi bosqich va ish jarayoni ustunlari
-- Date: 2026-11-19
--
-- Bosqichlar (orders.stage) ketma-ketligi:
--   reception    → "PDF buyurtma"        (mijoz tayyor PDF bergan)
--   design       → "Dizayn TB"           (texnik buyruq, dizayner ishlayapti)
--   design_ready → "Dizayn TY"           (YANGI: dizayn tayyor, bosmaga navbatda)
--   print        → "Bosma PDF" / "Bosma Muqova" (tracks_expected / tracks_done)
--   cutting      → "Bosmadan keyingi jarayon": Tikish, Laminatsiya, Termokley, Rezka, Qadoqlash
--                  (postpress_expected / postpress_done — faqat kitoblar)
--   ready        → "Tayyor"
--   delivered    → "Arxiv" (menejer o'tkazadi)
--
-- Faqat qo'shimcha o'zgarishlar: mavjud ustunlar va ma'lumotlarga tegmaydi.
-- advance_order_stage hozirgi (eski) saytdagi barcha o'tishlarni ham qo'llab-quvvatlaydi.

ALTER TYPE order_stage ADD VALUE IF NOT EXISTS 'design_ready' AFTER 'design';

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS intake_type TEXT CHECK (intake_type IN ('pdf', 'design')),
  ADD COLUMN IF NOT EXISTS customer_segment TEXT CHECK (customer_segment IN ('b2b', 'b2c')),
  ADD COLUMN IF NOT EXISTS postpress_expected TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS postpress_done TEXT[] NOT NULL DEFAULT '{}';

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
  v_allowed BOOLEAN;
BEGIN
  SELECT stage INTO v_current_stage FROM orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Buyurtma topilmadi');
  END IF;

  IF v_current_stage IS DISTINCT FROM p_expected_stage THEN
    RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Parallel o''zgarish aniqlandi. Sahifani yangilang.');
  END IF;

  IF p_to_stage = 'cancelled'::order_stage THEN
    IF NOT p_is_admin THEN
      RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Buyurtmani bekor qilish faqat Admin uchun ruxsat etilgan.');
    END IF;
  ELSE
    v_curr_idx := CASE v_current_stage::text
      WHEN 'reception' THEN 1 WHEN 'design' THEN 2 WHEN 'design_ready' THEN 3
      WHEN 'print' THEN 4 WHEN 'cutting' THEN 5 WHEN 'ready' THEN 6 WHEN 'delivered' THEN 7
      ELSE 0 END;
    v_to_idx := CASE p_to_stage::text
      WHEN 'reception' THEN 1 WHEN 'design' THEN 2 WHEN 'design_ready' THEN 3
      WHEN 'print' THEN 4 WHEN 'cutting' THEN 5 WHEN 'ready' THEN 6 WHEN 'delivered' THEN 7
      ELSE 0 END;

    IF v_curr_idx = 0 OR v_to_idx = 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Noma''lum bosqich holati');
    END IF;

    IF v_to_idx > v_curr_idx THEN
      -- Oldinga: bir qadam yoki ruxsat etilgan sakrashlar
      v_allowed := v_to_idx = v_curr_idx + 1
        OR (v_current_stage::text = 'reception' AND p_to_stage::text = 'design_ready') -- PDF buyurtma dizaynsiz
        OR (v_current_stage::text = 'design'    AND p_to_stage::text = 'print')        -- eski sayt (design → print)
        OR (v_current_stage::text = 'print'     AND p_to_stage::text = 'ready')        -- kitob bo'lmagan: bosmadan keyingi jarayon yo'q
        OR p_is_admin;
      IF NOT v_allowed THEN
        RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Noto''g''ri bosqich o''tishi. Ketma-ketlik buzildi.');
      END IF;
    ELSIF v_to_idx < v_curr_idx THEN
      IF NOT p_is_admin THEN
        RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Bosqichni orqaga qaytarish faqat Admin uchun ruxsat etilgan.');
      END IF;
    END IF;
  END IF;

  v_legacy_status := CASE p_to_stage::text
    WHEN 'reception' THEN 'new'
    WHEN 'design' THEN 'design'
    WHEN 'design_ready' THEN 'approval'
    WHEN 'print' THEN 'printing'
    WHEN 'cutting' THEN 'finishing'
    WHEN 'ready' THEN 'ready'
    WHEN 'delivered' THEN 'archived'
    WHEN 'cancelled' THEN 'cancelled'
    ELSE 'new'
  END;

  UPDATE orders
  SET stage = p_to_stage, status = v_legacy_status, updated_at = NOW()
  WHERE id = p_order_id AND stage = v_current_stage;

  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'BookFactory Error: Tranzaksiya davomida stage o''zgardi. Sahifani yangilang.');
  END IF;

  INSERT INTO order_stage_history (order_id, stage, changed_at, changed_by)
  VALUES (p_order_id, p_to_stage, NOW(), p_changed_by);

  RETURN jsonb_build_object('success', true, 'previous_stage', v_current_stage, 'new_stage', p_to_stage);
END;
$$;

REVOKE ALL ON FUNCTION advance_order_stage(UUID, order_stage, order_stage, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION advance_order_stage(UUID, order_stage, order_stage, TEXT, BOOLEAN) TO service_role;
