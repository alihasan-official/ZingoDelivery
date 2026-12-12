-- ============================================================================
-- Migration: 027_customer_tracking_projection.sql
-- Privacy-safe customer projection (extends 018, same ownership/admin
-- checks, same no-other-order/no-supplier exposure) with the fields the
-- tracking UI needs to stop guessing:
--   rider_accuracy_meters / rider_location_source / rider_is_stale
--     -- actual fix quality; stale means no fresh GPS for 60s. The UI must
--        never substitute the hub for a missing fix.
--   my_stop_status / pickup_state
--     -- whether MY parcel has actually been collected (trip: every pickup
--        stop for my order completed; legacy: out_for_delivery).
--   eta_minutes
--     -- now an ARRIVAL estimate: the sequencer's cumulative minutes minus
--        my own 2-minute delivery service allowance while my stop is
--        pending. Still derived only from my own delivery stop.
--   eta_computed_at -- trip route last recomputed (026 refresh cadence).
-- Run after 026. Idempotent.
-- ============================================================================

DROP FUNCTION IF EXISTS public.get_live_order_tracking(text, text);

CREATE FUNCTION public.get_live_order_tracking(
  p_phone TEXT,
  p_order_number TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_phone TEXT := btrim(COALESCE(p_phone, ''));
  v_order_number TEXT := btrim(COALESCE(p_order_number, ''));
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_phone = '' OR v_order_number = '' THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT jsonb_build_object(
    'id', o.id,
    'order_number', o.order_number,
    'status', o.status,
    'payment_status', o.payment_status,
    'total_payable', o.total_payable,
    'customer_name', o.customer_name,
    'delivery_address', o.delivery_address,
    'delivery_lat', o.delivery_lat,
    'delivery_lng', o.delivery_lng,
    'zone_name', z.name,
    'hub_lat', COALESCE(z.hub_lat, 22.3591),
    'hub_lng', COALESCE(z.hub_lng, 91.8215),
    'rider_id', o.rider_id,
    'rider_name', r.full_name,
    'rider_phone', r.phone,
    'rider_assigned', o.rider_id IS NOT NULL,
    'rider_lat', COALESCE(
      CASE
        WHEN o.status IN (
          'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery'
        ) THEN rl.latitude
      END,
      o.rider_lat
    ),
    'rider_lng', COALESCE(
      CASE
        WHEN o.status IN (
          'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery'
        ) THEN rl.longitude
      END,
      o.rider_lng
    ),
    'rider_location_updated_at', COALESCE(
      CASE
        WHEN o.status IN (
          'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery'
        ) THEN rl.updated_at
      END,
      o.rider_location_updated_at
    ),
    'rider_accuracy_meters', CASE
        WHEN o.status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery') THEN rl.accuracy_meters
      END,
    'rider_location_source', CASE
        WHEN o.status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery') AND rl.latitude IS NOT NULL THEN 'live'
        WHEN o.rider_lat IS NOT NULL AND o.rider_lng IS NOT NULL THEN 'legacy'
        ELSE NULL
      END,
    'rider_is_stale', CASE
        WHEN COALESCE(
      CASE WHEN o.status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery') THEN rl.updated_at END,
      o.rider_location_updated_at
    ) IS NULL THEN (o.rider_lat IS NOT NULL OR rl.latitude IS NOT NULL)
        WHEN COALESCE(
      CASE WHEN o.status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery') THEN rl.updated_at END,
      o.rider_location_updated_at
    ) < now() - interval '60 seconds' THEN true
        ELSE false
      END,
    'trip_id', o.trip_id,
    'stops_before_mine', (
      SELECT COUNT(*)::integer
      FROM public.delivery_stops AS ds
      JOIN public.delivery_stops AS mine
        ON mine.trip_id = ds.trip_id
       AND mine.order_id = o.id
       AND mine.kind = 'delivery'
      WHERE ds.trip_id = o.trip_id
        AND o.trip_id IS NOT NULL
        AND ds.sequence < mine.sequence
        AND ds.sequence > 0
        AND ds.status IN ('pending', 'arrived')
    ),
    'eta_minutes', (
      SELECT CASE
               WHEN ds.status IN ('pending', 'arrived') AND ds.eta_minutes IS NOT NULL
                 THEN GREATEST(1, ds.eta_minutes - 2)
               ELSE ds.eta_minutes
             END
      FROM public.delivery_stops AS ds
      WHERE ds.order_id = o.id AND ds.kind = 'delivery'
      LIMIT 1
    ),
    'eta_computed_at', (
      SELECT t.updated_at
      FROM public.delivery_trips AS t
      WHERE t.id = o.trip_id
    ),
    'my_stop_status', (
      SELECT ds.status
      FROM public.delivery_stops AS ds
      WHERE ds.order_id = o.id AND ds.kind = 'delivery'
      LIMIT 1
    ),
    'pickup_state', CASE
      WHEN o.trip_id IS NOT NULL THEN
        CASE WHEN EXISTS (
          SELECT 1
          FROM public.trip_stop_orders AS tso
          JOIN public.delivery_stops AS ps ON ps.id = tso.stop_id
          WHERE tso.order_id = o.id
            AND ps.kind = 'pickup'
            AND ps.status NOT IN ('completed', 'skipped')
        ) THEN 'collecting' ELSE 'collected' END
      WHEN o.status IN ('out_for_delivery', 'delivered') THEN 'collected'
      ELSE 'not_collected'
    END,
    'created_at', o.created_at,
    'delivered_at', o.delivered_at
  )
  INTO v_result
  FROM public.orders AS o
  LEFT JOIN public.zones AS z ON z.id = o.zone_id
  LEFT JOIN public.profiles AS r ON r.id = o.rider_id
  LEFT JOIN public.rider_locations AS rl ON rl.rider_id = o.rider_id
  WHERE o.order_number = v_order_number
    AND o.customer_phone = v_phone
    AND (o.customer_id = v_uid OR public.is_admin());

  IF v_result IS NULL THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_live_order_tracking(text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_live_order_tracking(text, text)
  TO authenticated;

COMMENT ON FUNCTION public.get_live_order_tracking(text, text) IS
  'Owner/admin order tracking snapshot with trip-aware stops_before_mine and eta_minutes (migration 018). Exposes only the caller''s own order projection.';
