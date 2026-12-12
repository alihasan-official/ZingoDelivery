-- ============================================================================
-- Migration: 020_trip_sequence_optimization.sql
-- apply_trip_sequence (service_role): writes a route-optimized stop order
-- computed server-side from an OSRM duration/distance matrix (see
-- lib/delivery/osrm.ts). Validates the exact pending stop set and
-- pickup-before-delivery precedence again in the database, sets
-- sequence_locked so the Haversine sequencer (016) does not overwrite the
-- optimized order, and records cumulative ETA minutes per stop using the
-- same service allowances as sequence_delivery_trip (pickup 3 min,
-- delivery 2 min). The app falls back to the 016 sequence when OSRM is
-- unavailable, so this RPC is an enhancement, never a dependency.
--
-- Run after 019_auto_dispatch.sql. Idempotent.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.apply_trip_sequence(
  p_trip_id uuid,
  p_stop_ids uuid[],
  p_leg_km numeric[],
  p_leg_minutes integer[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trip public.delivery_trips%ROWTYPE;
  v_pending_count integer;
  v_stop public.delivery_stops%ROWTYPE;
  v_placed uuid[];
  v_cum_km numeric := 0;
  v_cum_min integer := 0;
  v_i integer;
BEGIN
  IF p_trip_id IS NULL OR p_stop_ids IS NULL
     OR cardinality(p_stop_ids) = 0
     OR cardinality(p_stop_ids) <> COALESCE(cardinality(p_leg_km), 0)
     OR cardinality(p_stop_ids) <> COALESCE(cardinality(p_leg_minutes), 0) THEN
    RAISE EXCEPTION 'Stop sequence and leg arrays are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = p_trip_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_trip.status NOT IN ('open', 'claimed', 'in_progress') THEN
    RAISE EXCEPTION 'This trip can no longer be resequenced' USING ERRCODE = '22023';
  END IF;

  IF (
    SELECT COUNT(DISTINCT x)::integer FROM unnest(p_stop_ids) AS x
  ) <> cardinality(p_stop_ids) THEN
    RAISE EXCEPTION 'Duplicate stops in sequence' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*)::integer INTO v_pending_count
  FROM public.delivery_stops
  WHERE trip_id = p_trip_id AND status IN ('pending', 'arrived');

  IF v_pending_count <> cardinality(p_stop_ids) OR EXISTS (
    SELECT 1
    FROM unnest(p_stop_ids) AS x
    LEFT JOIN public.delivery_stops AS s ON s.id = x AND s.trip_id = p_trip_id
    WHERE s.id IS NULL OR s.status NOT IN ('pending', 'arrived')
  ) THEN
    RAISE EXCEPTION 'Sequence must cover exactly the pending stops' USING ERRCODE = '22023';
  END IF;

  -- Precedence: a delivery stop may only be placed after every pickup stop
  -- linked to its order is placed, completed, or skipped.
  SELECT COALESCE(array_agg(s.id), '{}'::uuid[]) INTO v_placed
  FROM public.delivery_stops AS s
  WHERE s.trip_id = p_trip_id AND s.kind = 'pickup' AND s.status IN ('completed', 'skipped');

  FOR v_i IN 1 .. cardinality(p_stop_ids) LOOP
    SELECT * INTO v_stop FROM public.delivery_stops WHERE id = p_stop_ids[v_i];

    IF v_stop.kind = 'delivery' AND EXISTS (
      SELECT 1
      FROM public.trip_stop_orders AS tso
      JOIN public.delivery_stops AS ps ON ps.id = tso.stop_id
      WHERE tso.order_id = v_stop.order_id
        AND ps.kind = 'pickup'
        AND ps.status NOT IN ('completed', 'skipped')
        AND NOT (ps.id = ANY (v_placed))
    ) THEN
      RAISE EXCEPTION 'Delivery stop placed before its pickups' USING ERRCODE = '22023';
    END IF;

    v_cum_km := v_cum_km + GREATEST(COALESCE(p_leg_km[v_i], 0), 0);
    v_cum_min := v_cum_min
      + GREATEST(COALESCE(p_leg_minutes[v_i], 0), 0)
      + CASE v_stop.kind WHEN 'pickup' THEN 3 ELSE 2 END;

    UPDATE public.delivery_stops
    SET sequence = v_i,
        sequence_locked = true,
        distance_from_prev_km = round(GREATEST(COALESCE(p_leg_km[v_i], 0), 0), 2),
        eta_minutes = v_cum_min
    WHERE id = v_stop.id;

    v_placed := array_append(v_placed, v_stop.id);
  END LOOP;

  UPDATE public.delivery_trips
  SET estimated_distance_km = round(v_cum_km, 2),
      estimated_duration_min = v_cum_min,
      route_version = route_version + 1,
      updated_at = now()
  WHERE id = p_trip_id;

  INSERT INTO public.trip_events (trip_id, actor_id, event_type, detail)
  VALUES (
    p_trip_id, NULL, 'trip_sequence_optimized',
    jsonb_build_object('source', 'osrm', 'stop_count', cardinality(p_stop_ids))
  );

  RETURN jsonb_build_object(
    'trip_id', p_trip_id,
    'stop_count', cardinality(p_stop_ids),
    'estimated_distance_km', round(v_cum_km, 2),
    'estimated_duration_min', v_cum_min
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_trip_sequence(uuid, uuid[], numeric[], integer[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_trip_sequence(uuid, uuid[], numeric[], integer[]) TO service_role;

COMMENT ON FUNCTION public.apply_trip_sequence(uuid, uuid[], numeric[], integer[]) IS
  'Writes an OSRM-optimized, precedence-valid stop sequence and locks it (migration 020). service_role only.';
