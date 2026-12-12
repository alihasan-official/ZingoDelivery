-- ============================================================================
-- 033: Trip stop exceptions (Wave 5)
--
-- Riders can legally report the things that actually go wrong on a run:
-- wrong pin, customer unavailable, supplier closed, or a generic failure.
-- The stop is marked failed (never silently completed), an audit event is
-- written to trip_events, and the remaining route is re-sequenced (or the
-- trip is closed as partial when nothing remains). Orders are NOT cancelled
-- or settled here: an admin follows up via the existing order flows.
--
-- Idempotent; safe to re-run. Apply after 032.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_trip_stop_exception(
  p_stop_id uuid,
  p_exception_type text,
  p_detail text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_stop public.delivery_stops%ROWTYPE;
  v_trip public.delivery_trips%ROWTYPE;
  v_detail text := left(btrim(COALESCE(p_detail, '')), 300);
  v_remaining integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_stop_id IS NULL THEN
    RAISE EXCEPTION 'Stop id is required' USING ERRCODE = '22023';
  END IF;

  IF p_exception_type NOT IN ('wrong_pin', 'customer_unavailable', 'supplier_closed', 'failed') THEN
    RAISE EXCEPTION 'Invalid exception type: %', p_exception_type
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'rider' AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_stop
  FROM public.delivery_stops
  WHERE id = p_stop_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stop not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_trip
  FROM public.delivery_trips
  WHERE id = v_stop.trip_id
  FOR UPDATE;

  IF v_trip.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'This trip is not assigned to you' USING ERRCODE = '42501';
  END IF;

  IF v_trip.status NOT IN ('claimed', 'in_progress') THEN
    RAISE EXCEPTION 'This trip is no longer active' USING ERRCODE = '22023';
  END IF;

  IF v_stop.status NOT IN ('pending', 'arrived') THEN
    RAISE EXCEPTION 'This stop can no longer be marked with an exception'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.delivery_stops
  SET status = 'failed'
  WHERE id = v_stop.id
  RETURNING * INTO v_stop;

  UPDATE public.delivery_trips
  SET status = 'in_progress',
      started_at = COALESCE(started_at, now())
  WHERE id = v_trip.id
    AND status = 'claimed';

  INSERT INTO public.trip_events (trip_id, order_id, stop_id, actor_id, event_type, detail)
  VALUES (
    v_trip.id,
    v_stop.order_id,
    v_stop.id,
    v_uid,
    'stop_exception',
    jsonb_build_object(
      'exception_type', p_exception_type,
      'kind', v_stop.kind,
      'stop_key', v_stop.stop_key,
      'detail', NULLIF(v_detail, '')
    )
  );

  SELECT COUNT(*)::integer INTO v_remaining
  FROM public.delivery_stops
  WHERE trip_id = v_trip.id
    AND status IN ('pending', 'arrived');

  IF v_remaining = 0 THEN
    UPDATE public.delivery_trips
    SET status = 'partial',
        completed_at = now()
    WHERE id = v_trip.id
    RETURNING status INTO v_trip.status;
  ELSE
    PERFORM public.sequence_delivery_trip(v_trip.id);
    SELECT status INTO v_trip.status
    FROM public.delivery_trips
    WHERE id = v_trip.id;
  END IF;

  RETURN jsonb_build_object(
    'stop_id', v_stop.id,
    'status', 'failed',
    'exception_type', p_exception_type,
    'trip_id', v_trip.id,
    'trip_status', v_trip.status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_trip_stop_exception(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_trip_stop_exception(uuid, text, text)
  TO authenticated;
