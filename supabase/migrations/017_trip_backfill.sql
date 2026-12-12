-- ============================================================================
-- Migration: 017_trip_backfill.sql
-- Backfills one single-order delivery trip for every order that already has
-- a rider and is still active, so in-flight deliveries show up in the new
-- trip model exactly as they are. Delivered/cancelled and unassigned orders
-- are untouched. Idempotent: only orders with trip_id IS NULL are processed
-- and every trip created here is claimed by the order's current rider.
--
-- Run after 016_delivery_trips.sql.
-- ============================================================================

DO $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_trip_id uuid;
  v_trip_ids uuid[] := '{}'::uuid[];
  v_trip uuid;
BEGIN
  FOR v_order IN
    SELECT *
    FROM public.orders
    WHERE trip_id IS NULL
      AND rider_id IS NOT NULL
      AND status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery')
    ORDER BY rider_id, created_at
  LOOP
    INSERT INTO public.delivery_trips (rider_id, status, zone_id, created_by, claimed_at, started_at)
    VALUES (
      v_order.rider_id,
      CASE WHEN v_order.status = 'out_for_delivery' THEN 'in_progress' ELSE 'claimed' END,
      v_order.zone_id,
      NULL,
      now(),
      CASE WHEN v_order.status = 'out_for_delivery' THEN now() ELSE NULL END
    )
    RETURNING id INTO v_trip_id;

    INSERT INTO public.trip_orders (trip_id, order_id, rider_cost_snapshot, cod_snapshot)
    VALUES (v_trip_id, v_order.id, v_order.rider_cost, v_order.total_payable);

    UPDATE public.orders SET trip_id = v_trip_id WHERE id = v_order.id;

    PERFORM public.build_delivery_stops_for_order(v_trip_id, v_order.id);

    -- Preserve pickup progress already ticked under migration 014.
    UPDATE public.delivery_stops AS ds
    SET status = 'completed',
        completed_at = COALESCE((
          SELECT c.completed_at
          FROM public.rider_pickup_completions AS c
          WHERE c.order_id = v_order.id
            AND c.stop_key = ds.stop_key
            AND c.completed_at IS NOT NULL
        ), now())
    WHERE ds.trip_id = v_trip_id
      AND ds.kind = 'pickup'
      AND EXISTS (
        SELECT 1
        FROM public.rider_pickup_completions AS c
        WHERE c.order_id = v_order.id
          AND c.stop_key = ds.stop_key
          AND c.completed_at IS NOT NULL
      );

    INSERT INTO public.trip_events (trip_id, order_id, actor_id, event_type, detail)
    VALUES (
      v_trip_id, v_order.id, v_order.rider_id, 'trip_backfilled',
      jsonb_build_object('order_status', v_order.status)
    );

    v_trip_ids := array_append(v_trip_ids, v_trip_id);
  END LOOP;

  FOREACH v_trip IN ARRAY v_trip_ids LOOP
    PERFORM public.sequence_delivery_trip(v_trip);
  END LOOP;
END;
$$;
