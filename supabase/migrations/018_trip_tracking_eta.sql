-- ============================================================================
-- Migration: 018_trip_tracking_eta.sql
-- Trip-aware customer tracking: identical owner/admin checks and privacy
-- projection as migration 008, plus three additive fields derived from the
-- order's own delivery stop only:
--   trip_id, stops_before_mine, eta_minutes
-- No other order, stop, customer, or supplier information is ever exposed.
--
-- Run after 016_delivery_trips.sql. Idempotent.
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
      SELECT ds.eta_minutes
      FROM public.delivery_stops AS ds
      WHERE ds.order_id = o.id AND ds.kind = 'delivery'
      LIMIT 1
    ),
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
