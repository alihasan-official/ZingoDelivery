-- ============================================================================
-- 035: Tracking lookup throttle (Wave 7)
--
-- get_live_order_tracking is now VOLATILE and counts failed lookups per
-- (caller, phone) in tracking_lookup_throttle: after 10 failures in
-- 15 minutes it returns {'tracking_error':'rate_limited'} instead of the
-- order snapshot. A miss returns {'tracking_error':'not_found'} rather
-- than raising, so the counter write commits (an exception would roll
-- it back). Successful lookups clear the caller's row. The snapshot
-- shape for authorized owners is unchanged from migration 027.
--
-- Idempotent; safe to re-run. Apply after 034.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tracking_lookup_throttle (
  lookup_key text PRIMARY KEY,
  first_failed_at timestamptz NOT NULL DEFAULT now(),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  last_failed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tracking_lookup_throttle ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tracking_lookup_throttle FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS tracking_lookup_throttle_last_failed_idx
  ON public.tracking_lookup_throttle (last_failed_at);

DROP FUNCTION IF EXISTS public.get_live_order_tracking(text, text);

CREATE FUNCTION public.get_live_order_tracking(
  p_phone TEXT,
  p_order_number TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_phone TEXT := btrim(COALESCE(p_phone, ''));
  v_order_number TEXT := btrim(COALESCE(p_order_number, ''));
  v_result JSONB;
  v_key TEXT;
  v_failed_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_phone = '' OR v_order_number = '' THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  -- Failed-lookup throttle (wave 7): keyed by caller + phone so one
  -- authenticated account cannot brute-force order numbers against a
  -- phone number. Only failures are counted; a success clears the row.
  v_key := md5(v_uid::text || '|' || v_phone);
  SELECT failed_count INTO v_failed_count
  FROM public.tracking_lookup_throttle
  WHERE lookup_key = v_key
    AND first_failed_at > now() - interval '15 minutes';

  IF FOUND AND v_failed_count >= 10 THEN
    RETURN jsonb_build_object('tracking_error', 'rate_limited');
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
    INSERT INTO public.tracking_lookup_throttle (
      lookup_key, first_failed_at, failed_count, last_failed_at
    )
    VALUES (v_key, now(), 1, now())
    ON CONFLICT (lookup_key) DO UPDATE
    SET
      failed_count = CASE
        WHEN public.tracking_lookup_throttle.first_failed_at > now() - interval '15 minutes'
          THEN public.tracking_lookup_throttle.failed_count + 1
        ELSE 1
      END,
      first_failed_at = CASE
        WHEN public.tracking_lookup_throttle.first_failed_at > now() - interval '15 minutes'
          THEN public.tracking_lookup_throttle.first_failed_at
        ELSE now()
      END,
      last_failed_at = now()
    RETURNING failed_count INTO v_failed_count;

    DELETE FROM public.tracking_lookup_throttle
    WHERE last_failed_at < now() - interval '1 day'
      AND lookup_key <> v_key;

    -- Sentinel return (not an exception) so the throttle write commits.
    RETURN jsonb_build_object('tracking_error', 'not_found');
  END IF;

  DELETE FROM public.tracking_lookup_throttle
  WHERE lookup_key = v_key;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_live_order_tracking(text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_live_order_tracking(text, text)
  TO authenticated;
