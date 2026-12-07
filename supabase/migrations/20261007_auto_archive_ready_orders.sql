-- BookFactory: Auto-archive ready orders older than 5 days
-- Date: 2026-10-07

CREATE OR REPLACE FUNCTION auto_archive_expired_ready_orders()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INT := 0;
  r RECORD;
BEGIN
  FOR r IN 
    SELECT o.id 
    FROM orders o
    WHERE o.stage = 'ready'
      AND COALESCE(
        (SELECT changed_at FROM order_stage_history WHERE order_id = o.id AND stage = 'ready' ORDER BY changed_at DESC LIMIT 1),
        o.updated_at,
        o.created_at
      ) <= NOW() - INTERVAL '5 days'
  LOOP
    PERFORM advance_order_stage(r.id, 'ready'::order_stage, 'delivered'::order_stage, 'system:auto-archive-5-days', TRUE);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;
