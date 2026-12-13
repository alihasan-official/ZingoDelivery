-- ============================================================================
-- 031: Single money path (Wave 3)
--
-- The COD settlement (stock deduction + order delivered + cod_ledger
-- insert) now lives in one canonical function, public.settle_order_cod.
-- complete_rider_delivery (legacy single-order path) and the delivery
-- branch of complete_trip_stop (trip path) both call it, so the stock
-- is deducted and the ledger row written exactly once per order.
--
-- Idempotent: safe to re-run.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- settle_order_cod: the single canonical COD settlement.
--
-- Converts inventory reservations into deductions, marks the order
-- delivered (payment collected by rider), and inserts the cod_ledger row.
-- Idempotent: if the order is already delivered (status transition raced),
-- the existing ledger row is kept and the call is a no-op success.
--
-- Used by complete_rider_delivery (legacy) and by the delivery branch of
-- complete_trip_stop (trip) so stock is deducted and the ledger row is
-- written exactly once per order.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_order_cod(
  p_order_id uuid,
  p_collected_amount numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_order public.orders%ROWTYPE;
  v_already boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF p_collected_amount IS NULL OR p_collected_amount < 0 THEN
    RAISE EXCEPTION 'A non-negative collected amount is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  -- Prevent settlement of trip orders via legacy single-order path.
  -- Trip orders must be completed via complete_trip_stop which sequences stops.
  IF v_order.trip_id IS NOT NULL THEN
    RAISE EXCEPTION 'This order belongs to a trip. Use complete_trip_stop.' USING ERRCODE = '22023';
  END IF;

  -- Idempotent replay: order already delivered.
  IF v_order.status = 'delivered' THEN
    v_already := true;
  ELSE
    IF v_order.status <> 'out_for_delivery' THEN
      RAISE EXCEPTION 'Order is not out for delivery' USING ERRCODE = '22023';
    END IF;
    IF v_order.rider_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'You are not assigned to this order' USING ERRCODE = '42501';
    END IF;
    IF p_collected_amount <> v_order.total_payable THEN
      RAISE EXCEPTION 'Collected amount must equal the total payable (৳%)', v_order.total_payable
        USING ERRCODE = '22023';
    END IF;

    -- Convert reservations into actual stock deductions.
    UPDATE public.inventory_sources AS s
    SET stock_qty = GREATEST(s.stock_qty - task.qty, 0),
        reserved_qty = GREATEST(s.reserved_qty - task.qty, 0),
        updated_at = now()
    FROM (
      SELECT
        inventory_source_id,
        SUM(quantity)::integer AS qty
      FROM public.fulfillment_tasks
      WHERE order_id = p_order_id
        AND inventory_source_id IS NOT NULL
      GROUP BY inventory_source_id
    ) AS task
    WHERE s.id = task.inventory_source_id;

    UPDATE public.orders
    SET status = 'delivered',
        payment_status = 'collected_by_rider',
        delivered_at = now()
    WHERE id = p_order_id;

    INSERT INTO public.cod_ledger (
      order_id,
      rider_id,
      expected_amount,
      collected_amount,
      deposited_amount,
      status
    )
    VALUES (
      p_order_id,
      v_uid,
      v_order.total_payable,
      p_collected_amount,
      0,
      'pending_deposit'
    )
    ON CONFLICT (order_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'delivered',
    'already_settled', v_already
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_order_cod(uuid, numeric)
  FROM PUBLIC, anon, authenticated;
-- Only complete_rider_delivery and complete_trip_stop (SECURITY DEFINER) may call settle_order_cod.

CREATE OR REPLACE FUNCTION public.complete_rider_delivery(
  p_order_id uuid,
  p_collected_amount numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF p_collected_amount IS NULL OR p_collected_amount < 0 THEN
    RAISE EXCEPTION 'A non-negative collected amount is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You are not assigned to this order'
      USING ERRCODE = '42501';
  END IF;

  -- Trip orders must be completed via complete_trip_stop (sequenced stops).
  IF v_order.trip_id IS NOT NULL THEN
    RAISE EXCEPTION 'This order belongs to a trip. Use complete_trip_stop.' USING ERRCODE = '22023';
  END IF;

  IF v_order.status <> 'out_for_delivery' THEN
    RAISE EXCEPTION 'Order is not out for delivery'
      USING ERRCODE = '22023';
  END IF;

  IF p_collected_amount <> v_order.total_payable THEN
    RAISE EXCEPTION 'Collected amount must equal the total payable (৳%)',
      v_order.total_payable
      USING ERRCODE = '22023';
  END IF;

  
    -- Single canonical settlement (wave 3): stock deduction, order
    -- delivered + cod_ledger insert, idempotent by order status.
    PERFORM public.settle_order_cod(
      p_order_id => p_order_id,
      p_collected_amount => p_collected_amount
    );
RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'delivered',
    'payment_status', 'collected_by_rider',
    'collected_amount', p_collected_amount
  );
END;
$$;
REVOKE ALL ON FUNCTION public.complete_rider_delivery(uuid, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_rider_delivery(uuid, numeric)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_trip_stop(
  p_stop_id uuid,
  p_completion_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stop public.delivery_stops%ROWTYPE;
  v_trip public.delivery_trips%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_linked_order record;
  v_trip_id uuid;
  v_remaining integer;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_stop_id IS NULL OR p_completion_key IS NULL THEN
    RAISE EXCEPTION 'Stop and completion key are required' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'rider' AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  SELECT trip_id INTO v_trip_id FROM public.delivery_stops WHERE id = p_stop_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stop not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = v_trip_id FOR UPDATE;
  SELECT * INTO v_stop FROM public.delivery_stops WHERE id = p_stop_id FOR UPDATE;

  IF v_trip.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'This trip is not assigned to you' USING ERRCODE = '42501';
  END IF;

  IF v_trip.status NOT IN ('claimed', 'in_progress') THEN
    RAISE EXCEPTION 'This trip is no longer active' USING ERRCODE = '22023';
  END IF;

  IF v_stop.completed_at IS NOT NULL THEN
    IF v_stop.completion_key IS NOT DISTINCT FROM p_completion_key THEN
      RETURN jsonb_build_object(
        'stop_id', v_stop.id,
        'status', v_stop.status,
        'trip_id', v_trip.id,
        'trip_status', v_trip.status,
        'idempotent_replay', true
      );
    END IF;
    RAISE EXCEPTION 'This stop was already completed' USING ERRCODE = '22023';
  END IF;

  IF v_stop.status NOT IN ('pending', 'arrived') THEN
    RAISE EXCEPTION 'This stop can no longer be completed' USING ERRCODE = '22023';
  END IF;

  -- Precedence: a delivery waits for every pickup stop of its order.
  IF v_stop.kind = 'delivery' AND EXISTS (
    SELECT 1
    FROM public.trip_stop_orders AS tso
    JOIN public.delivery_stops AS ps ON ps.id = tso.stop_id
    WHERE tso.order_id = v_stop.order_id
      AND ps.kind = 'pickup'
      AND ps.status NOT IN ('completed', 'skipped')
  ) THEN
    RAISE EXCEPTION 'Collect every pickup stop for this order first'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.delivery_stops
  SET status = 'completed',
      completed_at = now(),
      completion_key = p_completion_key
  WHERE id = v_stop.id
  RETURNING * INTO v_stop;

  UPDATE public.delivery_trips
  SET status = 'in_progress',
      started_at = COALESCE(started_at, now())
  WHERE id = v_trip.id AND status = 'claimed';

  v_result := jsonb_build_object(
    'stop_id', v_stop.id,
    'status', 'completed',
    'kind', v_stop.kind,
    'trip_id', v_trip.id
  );

  IF v_stop.kind = 'pickup' THEN
    -- Move each fully-collected order that is ready onto the road.
    FOR v_linked_order IN
      SELECT tso.order_id
      FROM public.trip_stop_orders AS tso
      WHERE tso.stop_id = v_stop.id
    LOOP
      SELECT * INTO v_order FROM public.orders WHERE id = v_linked_order.order_id FOR UPDATE;
      IF FOUND AND v_order.status = 'ready_for_pickup' AND NOT EXISTS (
        SELECT 1
        FROM public.trip_stop_orders AS tso2
        JOIN public.delivery_stops AS ps ON ps.id = tso2.stop_id
        WHERE tso2.order_id = v_order.id
          AND ps.kind = 'pickup'
          AND ps.status NOT IN ('completed', 'skipped')
      ) THEN
        UPDATE public.orders
        SET status = 'out_for_delivery'
        WHERE id = v_order.id;
      END IF;
    END LOOP;
  ELSE
    SELECT * INTO v_order FROM public.orders WHERE id = v_stop.order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_order.rider_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'You are not assigned to this order' USING ERRCODE = '42501';
    END IF;

    IF v_order.status <> 'out_for_delivery' THEN
      RAISE EXCEPTION 'Order is not out for delivery' USING ERRCODE = '22023';
    END IF;


    -- Single canonical settlement (wave 3).
    PERFORM public.settle_order_cod(
      p_order_id => v_order.id,
      p_collected_amount => v_order.total_payable
    );
    UPDATE public.delivery_stops
    SET cod_amount = v_order.total_payable
    WHERE id = v_stop.id;

    v_result := v_result || jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'order_status', 'delivered',
      'collected_amount', v_order.total_payable
    );
  END IF;

  INSERT INTO public.trip_events (trip_id, order_id, stop_id, actor_id, event_type, detail)
  VALUES (
    v_trip.id,
    CASE WHEN v_stop.kind = 'delivery' THEN v_stop.order_id ELSE NULL END,
    v_stop.id,
    v_uid,
    'stop_completed',
    jsonb_build_object('kind', v_stop.kind, 'stop_key', v_stop.stop_key)
  );

  SELECT COUNT(*)::integer INTO v_remaining
  FROM public.delivery_stops
  WHERE trip_id = v_trip.id AND status IN ('pending', 'arrived');

  IF v_remaining = 0 THEN
    UPDATE public.delivery_trips
    SET status = CASE
          WHEN EXISTS (
            SELECT 1 FROM public.delivery_stops
            WHERE trip_id = v_trip.id AND status IN ('failed', 'skipped')
          ) THEN 'partial'
          ELSE 'completed'
        END,
        completed_at = now()
    WHERE id = v_trip.id
    RETURNING status INTO v_trip.status;
  ELSE
    PERFORM public.sequence_delivery_trip(v_trip.id);
    SELECT status INTO v_trip.status FROM public.delivery_trips WHERE id = v_trip.id;
  END IF;

  RETURN v_result || jsonb_build_object('trip_status', v_trip.status);
END;
$$;
REVOKE ALL ON FUNCTION public.complete_trip_stop(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_trip_stop(uuid, uuid) TO authenticated;
