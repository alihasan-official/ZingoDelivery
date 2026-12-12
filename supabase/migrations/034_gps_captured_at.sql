-- ============================================================================
-- 034: GPS capture-time ordering (Wave 6)
--
-- rider_locations gains captured_at (device fix time). The heartbeat now
-- accepts an optional p_captured_at: a fix captured earlier than the one
-- already stored is rejected as stale_capture instead of moving the rider
-- backwards (two tabs / retried packets). Sequence-number protection is
-- unchanged; fan-out to orders.rider_* is unchanged (compatibility only).
--
-- The 7-arg overload is dropped and replaced by an 8-arg version whose
-- new parameter defaults to NULL, so existing 7-arg named calls keep
-- working. Idempotent; safe to re-run. Apply after 033.
-- ============================================================================

ALTER TABLE public.rider_locations
  ADD COLUMN IF NOT EXISTS captured_at TIMESTAMPTZ;

UPDATE public.rider_locations
SET captured_at = updated_at
WHERE captured_at IS NULL;

DROP FUNCTION IF EXISTS public.update_rider_location(
  double precision,
  double precision,
  double precision,
  double precision,
  double precision,
  uuid,
  bigint
);

CREATE OR REPLACE FUNCTION public.update_rider_location(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_accuracy_meters DOUBLE PRECISION DEFAULT NULL,
  p_heading_degrees DOUBLE PRECISION DEFAULT NULL,
  p_speed_mps DOUBLE PRECISION DEFAULT NULL,
  p_session_id UUID DEFAULT NULL,
  p_sequence_number BIGINT DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := clock_timestamp();
  v_eligible_order_count INTEGER := 0;
  v_location public.rider_locations%ROWTYPE;
  v_next_sequence BIGINT := 0;
  v_captured TIMESTAMPTZ;
  v_existing_captured TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_lat IS NULL OR NOT (p_lat >= -90 AND p_lat <= 90)
     OR p_lng IS NULL OR NOT (p_lng >= -180 AND p_lng <= 180) THEN
    RAISE EXCEPTION 'Invalid rider location' USING ERRCODE = '22023';
  END IF;

  IF p_accuracy_meters IS NOT NULL AND NOT (p_accuracy_meters >= 0) THEN
    RAISE EXCEPTION 'Invalid rider location accuracy' USING ERRCODE = '22023';
  END IF;

  IF p_heading_degrees IS NOT NULL
     AND NOT (p_heading_degrees >= 0 AND p_heading_degrees <= 360) THEN
    RAISE EXCEPTION 'Invalid rider heading' USING ERRCODE = '22023';
  END IF;

  IF p_speed_mps IS NOT NULL AND NOT (p_speed_mps >= 0) THEN
    RAISE EXCEPTION 'Invalid rider speed' USING ERRCODE = '22023';
  END IF;

  IF p_sequence_number IS NOT NULL AND p_sequence_number < 0 THEN
    RAISE EXCEPTION 'Invalid rider location sequence' USING ERRCODE = '22023';
  END IF;

  -- Capture-time ordering: the device timestamp is client-supplied, so it
  -- is range-checked before it may influence stale-fix rejection.
  v_captured := LEAST(COALESCE(p_captured_at, v_now), v_now + interval '5 minutes');
  IF v_captured < v_now - interval '15 minutes' THEN
    RAISE EXCEPTION 'Rider location fix is too old' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = v_uid
      AND role = 'rider'
      AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT COUNT(*)::INTEGER
  INTO v_eligible_order_count
  FROM public.orders AS o
  WHERE o.rider_id = v_uid
    AND o.status IN (
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'out_for_delivery'
    );

  IF v_eligible_order_count = 0 THEN
    RAISE EXCEPTION 'No active delivery is assigned to this rider'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.rider_locations (
    rider_id,
    latitude,
    longitude,
    accuracy_meters,
    heading_degrees,
    speed_mps,
    updated_at,
    captured_at,
    session_id,
    sequence_number
  )
  VALUES (
    v_uid,
    p_lat,
    p_lng,
    p_accuracy_meters,
    p_heading_degrees,
    p_speed_mps,
    v_now,
    v_captured,
    p_session_id,
    COALESCE(p_sequence_number, 1)
  )
  ON CONFLICT (rider_id) DO NOTHING
  RETURNING * INTO v_location;

  IF NOT FOUND THEN
    SELECT *
    INTO v_location
    FROM public.rider_locations
    WHERE rider_id = v_uid
    FOR UPDATE;

    -- Same-session retries/older queued fixes must not move the rider
    -- backwards. Returning the stored row lets the client resynchronise its
    -- sequence counter instead of treating the request as a hard failure.
    IF p_sequence_number IS NOT NULL
       AND v_location.session_id IS NOT DISTINCT FROM p_session_id
       AND p_sequence_number <= v_location.sequence_number THEN
      RETURN jsonb_build_object(
        'accepted', false,
        'reason', 'stale_sequence',
        'rider_id', v_location.rider_id,
        'latitude', v_location.latitude,
        'longitude', v_location.longitude,
        'accuracy_meters', v_location.accuracy_meters,
        'heading_degrees', v_location.heading_degrees,
        'speed_mps', v_location.speed_mps,
        'updated_at', v_location.updated_at,
        'captured_at', COALESCE(v_location.captured_at, v_location.updated_at),
        'session_id', v_location.session_id,
        'sequence_number', v_location.sequence_number,
        'eligible_order_count', v_eligible_order_count,
        'location_source', 'rider_locations'
      );
    END IF;

    v_existing_captured := COALESCE(v_location.captured_at, v_location.updated_at);
    IF p_captured_at IS NOT NULL AND v_captured < v_existing_captured THEN
      RETURN jsonb_build_object(
        'accepted', false,
        'reason', 'stale_capture',
        'rider_id', v_location.rider_id,
        'latitude', v_location.latitude,
        'longitude', v_location.longitude,
        'accuracy_meters', v_location.accuracy_meters,
        'heading_degrees', v_location.heading_degrees,
        'speed_mps', v_location.speed_mps,
        'updated_at', v_location.updated_at,
        'captured_at', COALESCE(v_location.captured_at, v_location.updated_at),
        'session_id', v_location.session_id,
        'sequence_number', v_location.sequence_number,
        'eligible_order_count', v_eligible_order_count,
        'location_source', 'rider_locations'
      );
    END IF;

    v_next_sequence := v_location.sequence_number + 1;
    IF p_sequence_number IS NOT NULL THEN
      v_next_sequence := GREATEST(v_next_sequence, p_sequence_number);
    END IF;

    UPDATE public.rider_locations
    SET
      latitude = p_lat,
      longitude = p_lng,
      accuracy_meters = p_accuracy_meters,
      heading_degrees = p_heading_degrees,
      speed_mps = p_speed_mps,
      updated_at = v_now,
      captured_at = v_captured,
      session_id = COALESCE(p_session_id, session_id),
      sequence_number = v_next_sequence
    WHERE rider_id = v_uid
    RETURNING * INTO v_location;
  END IF;

  -- Compatibility fan-out: one heartbeat updates every eligible order's
  -- legacy rider_* fields. Terminal orders are deliberately excluded so a
  -- delivered order keeps its final snapshot rather than following the rider
  -- to a later delivery.
  UPDATE public.orders AS o
  SET
    rider_lat = v_location.latitude,
    rider_lng = v_location.longitude,
    rider_location_updated_at = v_location.updated_at
  WHERE o.rider_id = v_uid
    AND o.status IN (
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'out_for_delivery'
    );

  RETURN jsonb_build_object(
    'accepted', true,
    'rider_id', v_location.rider_id,
    'latitude', v_location.latitude,
    'longitude', v_location.longitude,
    'accuracy_meters', v_location.accuracy_meters,
    'heading_degrees', v_location.heading_degrees,
    'speed_mps', v_location.speed_mps,
    'updated_at', v_location.updated_at,
    'captured_at', COALESCE(v_location.captured_at, v_location.updated_at),
    'session_id', v_location.session_id,
    'sequence_number', v_location.sequence_number,
    'eligible_order_count', v_eligible_order_count,
    'location_source', 'rider_locations'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_rider_location(
  double precision,
  double precision,
  double precision,
  double precision,
  double precision,
  uuid,
  bigint,
  timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_rider_location(
  double precision,
  double precision,
  double precision,
  double precision,
  double precision,
  uuid,
  bigint,
  timestamptz
) TO authenticated;
