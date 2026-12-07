-- Kitob buyurtmalarini BITTA so'rovda yaratish (har kitob = alohida buyurtma).
-- Oldin: har kitobga 4 ta ketma-ket so'rov (raqam, buyurtma, tarix, kitob) + mijoz yangilash 2 ta.
-- Endi: bitta RPC, bitta tranzaksiya — xato bo'lsa hech narsa yozilmaydi (qo'lda tozalash kerak emas).
--
-- p_orders: [{ "order": { orders ustunlari… }, "item": { order_items ustunlari… } | null }, …]
-- Qaytaradi: [{ "orderId", "orderNumber", "itemId" }, …] (kirish tartibida)
-- Ustun turlari (enum, massiv, sana) jsonb_populate_record orqali jadvalning o'zidan olinadi.

CREATE OR REPLACE FUNCTION create_book_orders(p_orders jsonb, p_client_id uuid, p_changed_by text)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_elem jsonb;
  v_order jsonb;
  v_num text;
  v_order_id uuid;
  v_item_id uuid;
  v_out jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(p_orders) <> 'array' OR jsonb_array_length(p_orders) = 0 THEN
    RAISE EXCEPTION 'p_orders bo''sh';
  END IF;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_orders) LOOP
    v_num := get_next_order_number();
    v_order := COALESCE(v_elem->'order', '{}'::jsonb) || jsonb_build_object('order_number', v_num, 'client_id', p_client_id);

    INSERT INTO orders (
      order_number, order_name, client_id, manager_id, hashtags, stage, status, intake_type, customer_segment,
      postpress_expected, postpress_done, deadline, is_urgent, description, quantity, total_amount,
      prepayment_amount, remaining_amount, remaining_paid, tracks_expected, tracks_done
    )
    SELECT
      r.order_number, r.order_name, r.client_id, r.manager_id, COALESCE(r.hashtags, '{}'), r.stage, r.status,
      r.intake_type, r.customer_segment, COALESCE(r.postpress_expected, '{}'), COALESCE(r.postpress_done, '{}'),
      r.deadline, COALESCE(r.is_urgent, false), r.description, r.quantity, COALESCE(r.total_amount, 0),
      COALESCE(r.prepayment_amount, 0), COALESCE(r.remaining_amount, 0), COALESCE(r.remaining_paid, false),
      COALESCE(r.tracks_expected, '{}'), COALESCE(r.tracks_done, '{}')
    FROM jsonb_populate_record(NULL::orders, v_order) r
    RETURNING id INTO v_order_id;

    INSERT INTO order_stage_history (order_id, stage, changed_by)
    SELECT v_order_id, o.stage, p_changed_by FROM orders o WHERE o.id = v_order_id;

    v_item_id := NULL;
    IF jsonb_typeof(v_elem->'item') = 'object' THEN
      INSERT INTO order_items (order_id, name, quantity, unit_price, total_price, notes, spec)
      SELECT v_order_id, r.name, r.quantity, r.unit_price, r.total_price, r.notes, r.spec
      FROM jsonb_populate_record(NULL::order_items, v_elem->'item') r
      RETURNING id INTO v_item_id;
    END IF;

    v_out := v_out || jsonb_build_array(jsonb_build_object('orderId', v_order_id, 'orderNumber', v_num, 'itemId', v_item_id));
  END LOOP;

  IF p_client_id IS NOT NULL THEN
    UPDATE clients
    SET total_orders = COALESCE(total_orders, 0) + jsonb_array_length(p_orders),
        last_order_date = now(),
        status = CASE WHEN status = 'vip' THEN status ELSE 'active' END,
        updated_at = now()
    WHERE id = p_client_id;
  END IF;

  RETURN v_out;
END;
$$;

-- Faqat server (service_role) chaqira oladi
REVOKE ALL ON FUNCTION create_book_orders(jsonb, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION create_book_orders(jsonb, uuid, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION create_book_orders(jsonb, uuid, text) TO service_role;
