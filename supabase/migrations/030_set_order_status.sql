-- ============================================================================
-- 030: Single order status transition (Wave 2)
--
-- One canonical RPC for every order status change. Admin TS no longer
-- writes orders.status directly (that bypassed status-event recording,
-- ready_at stamping, trip sync and notification side effects).
--
-- Allowed transitions (skips allowed, forward only):
--   pending -> confirmed
--   confirmed -> preparing | ready_for_pickup
--   preparing -> ready_for_pickup
--   ready_for_pickup -> out_for_delivery
--   out_for_delivery -> delivered
-- Cancel uses cancel_order_and_release_stock (existing) with stock release.
--
-- Idempotent: safe to re-run.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_order_status(
  p_order_id uuid,
  p_to_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_order public.orders%ROWTYPE;
  v_allowed boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF p_to_status NOT IN (
    'confirmed', 'preparing', 'ready_for_pickup',
    'out_for_delivery', 'delivered'
  ) THEN
    RAISE EXCEPTION 'Invalid target status: %', p_to_status
      USING ERRCODE = '22023';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can change order status'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  v_allowed := (
    (p_to_status = 'confirmed' AND v_order.status = 'pending')
    OR (p_to_status = 'preparing'
        AND v_order.status = 'confirmed')
    OR (p_to_status = 'ready_for_pickup'
        AND v_order.status IN ('confirmed', 'preparing'))
    OR (p_to_status = 'out_for_delivery'
        AND v_order.status = 'ready_for_pickup')
    OR (p_to_status = 'delivered' AND v_order.status = 'out_for_delivery')
  );

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Illegal status transition: % -> %', v_order.status, p_to_status
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.orders
  SET status = p_to_status
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'from_status', v_order.status,
    'to_status', p_to_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_order_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_order_status(uuid, text) TO authenticated;
