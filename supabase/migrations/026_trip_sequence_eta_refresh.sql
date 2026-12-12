-- ============================================================================
-- Migration: 026_trip_sequence_eta_refresh.sql
-- Fixes two sequencing defects without changing the 016 planning model:
--   1. A sequence locked by the OSRM optimizer (migration 020) used to make
--      sequence_delivery_trip() a permanent no-op, so eta_minutes stayed
--      stale after stops were completed. Locked routes now keep their
--      optimized order but recompute remaining ETAs from the last
--      completed stop (or a fresh rider location, else the zone hub).
--   2. add_order_to_trip() inserts new stops at sequence 0; on a locked
--      trip the old no-op left them unsequenced (sorting first). Pending
--      stops are now unlocked and fully re-sequenced in that case only.
-- Rider-location anchoring is tightened from 15 minutes to 2 minutes.
-- Run after 025. Idempotent.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sequence_delivery_trip(p_trip_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trip public.delivery_trips%ROWTYPE;
  v_lat double precision;
  v_lng double precision;
  v_seq integer := 0;
  v_cum_km double precision := 0;
  v_cum_min integer := 0;
  v_leg_km double precision;
  v_stop public.delivery_stops%ROWTYPE;
  v_chosen uuid[] := '{}'::uuid[];
BEGIN
  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = p_trip_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.delivery_stops
    WHERE trip_id = p_trip_id AND sequence_locked
  ) THEN
    IF EXISTS (
      SELECT 1 FROM public.delivery_stops
      WHERE trip_id = p_trip_id
        AND status IN ('pending', 'arrived')
        AND sequence = 0
    ) THEN
      -- A stop was added after an OSRM-optimized sequence was locked
      -- (add_order_to_trip inserts new stops at sequence 0). Unlock the
      -- pending stops and re-sequenced normally below.
      UPDATE public.delivery_stops
      SET sequence_locked = false
      WHERE trip_id = p_trip_id
        AND status IN ('pending', 'arrived');
    ELSE
      -- Locked route: keep the optimized stop order, but recompute the
      -- remaining ETAs from the last completed stop (or a fresh rider
      -- location within 2 minutes, else the zone hub) instead of leaving
      -- stale cumulative values from the original anchor.
      SELECT lat, lng INTO v_lat, v_lng
      FROM public.delivery_stops
      WHERE trip_id = p_trip_id
        AND completed_at IS NOT NULL
        AND lat IS NOT NULL
      ORDER BY completed_at DESC
      LIMIT 1;

      IF v_lat IS NULL AND v_trip.rider_id IS NOT NULL THEN
        SELECT latitude, longitude INTO v_lat, v_lng
        FROM public.rider_locations
        WHERE rider_id = v_trip.rider_id
          AND updated_at >= now() - interval '2 minutes';
      END IF;

      IF v_lat IS NULL AND v_trip.zone_id IS NOT NULL THEN
        SELECT hub_lat, hub_lng INTO v_lat, v_lng
        FROM public.zones WHERE id = v_trip.zone_id;
      END IF;

      v_cum_km := 0;
      v_cum_min := 0;

      FOR v_stop IN
        SELECT s.*
        FROM public.delivery_stops AS s
        WHERE s.trip_id = p_trip_id
          AND s.status IN ('pending', 'arrived')
        ORDER BY s.sequence ASC, s.created_at ASC, s.id ASC
      LOOP
        v_leg_km := CASE
          WHEN v_lat IS NULL OR v_stop.lat IS NULL
            OR v_lng IS NULL OR v_stop.lng IS NULL THEN 0
          ELSE public.haversine_km(v_lat, v_lng, v_stop.lat, v_stop.lng) * 1.35
        END;

        v_cum_km := v_cum_km + v_leg_km;
        v_cum_min := v_cum_min
          + GREATEST(1, CEIL(v_leg_km / 25.0 * 60)::integer)
          + CASE v_stop.kind WHEN 'pickup' THEN 3 ELSE 2 END;

        UPDATE public.delivery_stops
        SET distance_from_prev_km = round(v_leg_km::numeric, 2),
            eta_minutes = v_cum_min
        WHERE id = v_stop.id;

        IF v_stop.lat IS NOT NULL AND v_stop.lng IS NOT NULL THEN
          v_lat := v_stop.lat;
          v_lng := v_stop.lng;
        END IF;
      END LOOP;

      RETURN;
    END IF;
  END IF;

  SELECT lat, lng INTO v_lat, v_lng
  FROM public.delivery_stops
  WHERE trip_id = p_trip_id AND completed_at IS NOT NULL AND lat IS NOT NULL
  ORDER BY completed_at DESC
  LIMIT 1;

  IF v_lat IS NULL AND v_trip.rider_id IS NOT NULL THEN
    SELECT latitude, longitude INTO v_lat, v_lng
    FROM public.rider_locations
    WHERE rider_id = v_trip.rider_id
      AND updated_at >= now() - interval '2 minutes';
  END IF;

  IF v_lat IS NULL AND v_trip.zone_id IS NOT NULL THEN
    SELECT hub_lat, hub_lng INTO v_lat, v_lng
    FROM public.zones WHERE id = v_trip.zone_id;
  END IF;

  LOOP
    SELECT s.* INTO v_stop
    FROM public.delivery_stops AS s
    WHERE s.trip_id = p_trip_id
      AND s.status IN ('pending', 'arrived')
      AND NOT (s.id = ANY (v_chosen))
      AND (
        s.kind = 'pickup'
        OR s.order_id IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM public.trip_stop_orders AS tso
          JOIN public.delivery_stops AS ps ON ps.id = tso.stop_id
          WHERE tso.order_id = s.order_id
            AND ps.kind = 'pickup'
            AND ps.status NOT IN ('completed', 'skipped')
            AND NOT (ps.id = ANY (v_chosen))
        )
      )
    ORDER BY
      CASE
        WHEN v_lat IS NULL OR s.lat IS NULL OR v_lng IS NULL OR s.lng IS NULL THEN 999999.0
        ELSE public.haversine_km(v_lat, v_lng, s.lat, s.lng) * 1.35
      END,
      CASE s.kind WHEN 'pickup' THEN 0 ELSE 1 END,
      s.sequence,
      s.created_at,
      s.id
    LIMIT 1;

    EXIT WHEN NOT FOUND;

    v_seq := v_seq + 1;
    v_leg_km := CASE
      WHEN v_lat IS NULL OR v_stop.lat IS NULL OR v_lng IS NULL OR v_stop.lng IS NULL THEN 0
      ELSE public.haversine_km(v_lat, v_lng, v_stop.lat, v_stop.lng) * 1.35
    END;
    v_cum_km := v_cum_km + v_leg_km;
    v_cum_min := v_cum_min
      + GREATEST(1, CEIL(v_leg_km / 25.0 * 60)::integer)
      + CASE v_stop.kind WHEN 'pickup' THEN 3 ELSE 2 END;

    UPDATE public.delivery_stops
    SET sequence = v_seq,
        distance_from_prev_km = round(v_leg_km::numeric, 2),
        eta_minutes = v_cum_min
    WHERE id = v_stop.id;

    v_chosen := array_append(v_chosen, v_stop.id);
    IF v_stop.lat IS NOT NULL AND v_stop.lng IS NOT NULL THEN
      v_lat := v_stop.lat;
      v_lng := v_stop.lng;
    END IF;
  END LOOP;

  UPDATE public.delivery_trips
  SET estimated_distance_km = round(v_cum_km::numeric, 2),
      estimated_duration_min = v_cum_min,
      route_version = route_version + 1,
      updated_at = now()
  WHERE id = p_trip_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sequence_delivery_trip(uuid) FROM PUBLIC, anon, authenticated;
