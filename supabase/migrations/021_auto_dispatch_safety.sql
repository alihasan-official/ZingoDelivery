-- ============================================================================
-- Migration: 021_auto_dispatch_safety.sql
-- Three safety tweaks to the auto-dispatch engine (019):
--
-- 1. Quiet-zone immediate singles. get_auto_dispatch_candidates() now tags
--    every candidate with candidate_kind:
--      'batch'            aged past wait_minutes, eligible for clustering
--      'immediate_single' ready now, but no other available order exists in
--                         the same zone (confirmed/preparing/ready) — no
--                         batch partner can appear, so the legacy pool gets
--                         it immediately instead of after the wait window
--      'released_single'  split out of an expired trip (see 2), awaiting
--                         its one-time legacy pool push
--    The engine clusters only 'batch' rows; singles are pushed once.
--
-- 2. Expiry splits the bundle. When an open trip expires unclaimed, its
--    orders are released straight to the legacy single-order pool with
--    auto_batch_excluded = true: they are never re-batched during this
--    ready episode (re-bundling a bundle riders already ignored only
--    delays COD singles). Exclusion resets when the order leaves and
--    re-enters ready_for_pickup (trigger below). Manual admin trip
--    creation (016) still works as an override. The old
--    retry_backoff_minutes setting and two-argument expire overload are
--    retired.
--
-- 3. Conservative pin spread. automation_settings.max_pin_km now starts at
--    3.5 km (only rows still at the old 6 km default are changed), is
--    capped at 6 km, and system_create_delivery_trip reads the setting
--    instead of a hard-coded 6 km so the knob works end to end. Manual
--    create_delivery_trip keeps its 6 km cap as an admin override.
--
-- All statements are idempotent. Run after 020_trip_sequence_optimization.sql.
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS auto_batch_excluded boolean NOT NULL DEFAULT false;

-- Exclusion is per ready episode: leaving ready_for_pickup clears it, so a
-- fresh ready cycle can batch normally again.
CREATE OR REPLACE FUNCTION public.set_order_ready_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'ready_for_pickup'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'ready_for_pickup') THEN
    NEW.ready_at := now();
    NEW.auto_batch_excluded := false;
  ELSIF NEW.status <> 'ready_for_pickup' THEN
    NEW.ready_at := NULL;
    NEW.pool_notified_at := NULL;
    NEW.auto_batch_available_at := NULL;
    NEW.auto_batch_excluded := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_set_ready_at ON public.orders;
CREATE TRIGGER orders_set_ready_at
  BEFORE INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_order_ready_at();

CREATE INDEX IF NOT EXISTS idx_orders_zone_status_available
  ON public.orders (zone_id, status, id)
  WHERE rider_id IS NULL AND trip_id IS NULL;

-- Start conservative: untouched 6 km defaults become 3.5 km; anything above
-- the supported cap is clamped before the tighter constraint is added.
UPDATE public.automation_settings SET max_pin_km = 3.5 WHERE max_pin_km = 6;
UPDATE public.automation_settings SET max_pin_km = 6 WHERE max_pin_km > 6;

ALTER TABLE public.automation_settings
  DROP CONSTRAINT IF EXISTS automation_settings_pin_check;
ALTER TABLE public.automation_settings
  ADD CONSTRAINT automation_settings_pin_check
  CHECK (max_pin_km > 0 AND max_pin_km <= 6);

COMMENT ON COLUMN public.orders.auto_batch_excluded IS
  'True after an auto trip expired unclaimed: order stays in the legacy pool and is not re-batched this ready episode (migration 021).';

-- ----------------------------------------------------------------------------
-- get_auto_dispatch_candidates (service_role): ready orders for the engine,
-- tagged by candidate_kind. 'batch' rows waited out the window and are not
-- in backoff/excluded; 'immediate_single' rows are fresh but their zone has
-- no other available order (confirmed/preparing/ready, not excluded) that
-- could become a batch partner; 'released_single' rows were split out of an
-- expired trip and still await their one-time pool push. Returns [] when
-- automation is disabled (or the settings row is missing).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_auto_dispatch_candidates()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings public.automation_settings%ROWTYPE;
  v_result jsonb;
BEGIN
  SELECT * INTO v_settings FROM public.automation_settings WHERE id = 1;
  IF NOT FOUND OR NOT v_settings.enabled THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(candidate ORDER BY candidate.ready_at ASC, candidate.created_at ASC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      o.id,
      o.order_number,
      o.status,
      o.created_at,
      o.ready_at,
      o.zone_id,
      COALESCE(z.name, 'Zone') AS zone_name,
      o.customer_name,
      o.delivery_address,
      o.delivery_lat,
      o.delivery_lng,
      o.total_payable,
      o.pool_notified_at,
      CASE
        WHEN o.auto_batch_excluded THEN 'released_single'
        WHEN o.ready_at <= now() - (v_settings.wait_minutes::text || ' minutes')::interval THEN 'batch'
        ELSE 'immediate_single'
      END AS candidate_kind,
      COALESCE((
        SELECT array_agg(DISTINCT 'supplier:' || t.supplier_id::text)
        FROM public.fulfillment_tasks AS t
        WHERE t.order_id = o.id
          AND t.source_type = 'supplier'
          AND t.supplier_id IS NOT NULL
      ), ARRAY[]::text[]) AS pickup_stop_keys
    FROM public.orders AS o
    LEFT JOIN public.zones AS z ON z.id = o.zone_id
    WHERE o.status = 'ready_for_pickup'
      AND o.rider_id IS NULL
      AND o.trip_id IS NULL
      AND o.ready_at IS NOT NULL
      AND (
        -- Split singles awaiting their pool push (retried every run until
        -- an eligible rider exists, stamped by the engine on success).
        (o.auto_batch_excluded AND o.pool_notified_at IS NULL)
        OR (
          NOT o.auto_batch_excluded
          AND (o.auto_batch_available_at IS NULL OR o.auto_batch_available_at <= now())
          AND (
            -- Aged past the batching window.
            o.ready_at <= now() - (v_settings.wait_minutes::text || ' minutes')::interval
            OR
            -- Quiet zone: no other available, non-excluded order in the
            -- same zone could become a batch partner right now.
            NOT EXISTS (
              SELECT 1
              FROM public.orders AS other
              WHERE other.id <> o.id
                AND other.zone_id IS NOT DISTINCT FROM o.zone_id
                AND other.rider_id IS NULL
                AND other.trip_id IS NULL
                AND NOT other.auto_batch_excluded
                AND other.status IN ('confirmed', 'preparing', 'ready_for_pickup')
            )
          )
        )
      )
  ) AS candidate;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_auto_dispatch_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_auto_dispatch_candidates() TO service_role;

-- ----------------------------------------------------------------------------
-- system_create_delivery_trip (service_role): same as 019, except the pin
-- spread limit comes from automation_settings.max_pin_km (falling back to
-- 6 km) instead of a hard-coded 6, and orders split by an expired trip
-- (auto_batch_excluded) are refused so the engine can never re-bundle them
-- mid-run.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.system_create_delivery_trip(p_order_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trip_id uuid;
  v_zone_id uuid;
  v_distinct_count integer;
  v_trip_cod numeric(10, 2);
  v_eligible jsonb;
  v_max_pin_km numeric(6, 2);
  v_order record;
BEGIN
  IF p_order_ids IS NULL OR cardinality(p_order_ids) < 2 THEN
    RAISE EXCEPTION 'Automatic trips need at least two orders' USING ERRCODE = '22023';
  END IF;

  IF cardinality(p_order_ids) > 3 THEN
    RAISE EXCEPTION 'A trip can contain at most 3 orders' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(DISTINCT x)::integer INTO v_distinct_count FROM unnest(p_order_ids) AS x;
  IF v_distinct_count <> cardinality(p_order_ids) THEN
    RAISE EXCEPTION 'Duplicate orders cannot be added to one trip' USING ERRCODE = '22023';
  END IF;

  PERFORM id FROM public.orders WHERE id = ANY (p_order_ids) ORDER BY id FOR UPDATE;

  IF (
    SELECT COUNT(*)::integer FROM public.orders WHERE id = ANY (p_order_ids)
  ) <> cardinality(p_order_ids) THEN
    RAISE EXCEPTION 'One or more orders were not found' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE id = ANY (p_order_ids)
      AND (rider_id IS NOT NULL OR trip_id IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'One of these orders is already assigned to a rider' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE id = ANY (p_order_ids)
      AND status <> 'ready_for_pickup'
  ) THEN
    RAISE EXCEPTION 'Only ready orders can be grouped into an automatic trip'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE id = ANY (p_order_ids)
      AND auto_batch_excluded
  ) THEN
    RAISE EXCEPTION 'This order was split from an expired trip and stays in the single-order pool'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(DISTINCT COALESCE(zone_id::text, 'none'))::integer
  INTO v_distinct_count
  FROM public.orders WHERE id = ANY (p_order_ids);

  IF v_distinct_count > 1 THEN
    RAISE EXCEPTION 'Orders in one trip must be in the same zone' USING ERRCODE = '22023';
  END IF;

  SELECT zone_id INTO v_zone_id
  FROM public.orders WHERE id = ANY (p_order_ids) LIMIT 1;

  SELECT max_pin_km INTO v_max_pin_km FROM public.automation_settings WHERE id = 1;
  v_max_pin_km := COALESCE(v_max_pin_km, 6);

  IF EXISTS (
    SELECT 1
    FROM public.orders AS a
    JOIN public.orders AS b ON b.id > a.id
    WHERE a.id = ANY (p_order_ids) AND b.id = ANY (p_order_ids)
      AND a.delivery_lat IS NOT NULL AND a.delivery_lng IS NOT NULL
      AND b.delivery_lat IS NOT NULL AND b.delivery_lng IS NOT NULL
      AND public.haversine_km(a.delivery_lat, a.delivery_lng, b.delivery_lat, b.delivery_lng) > v_max_pin_km
  ) THEN
    RAISE EXCEPTION 'Delivery addresses are too far apart for one trip (% km max)', v_max_pin_km
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(total_payable), 0) INTO v_trip_cod
  FROM public.orders WHERE id = ANY (p_order_ids);

  IF v_trip_cod > 5000 THEN
    RAISE EXCEPTION 'Trip COD exceeds the 5000 cash limit' USING ERRCODE = '22023';
  END IF;

  v_eligible := public.get_eligible_rider_ids_for_cod(v_trip_cod);
  IF jsonb_array_length(v_eligible) = 0 THEN
    RAISE EXCEPTION 'No eligible rider can claim this trip right now' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.delivery_trips (rider_id, status, zone_id, created_by)
  VALUES (NULL, 'open', v_zone_id, NULL)
  RETURNING id INTO v_trip_id;

  INSERT INTO public.trip_orders (trip_id, order_id, rider_cost_snapshot, cod_snapshot)
  SELECT v_trip_id, o.id, o.rider_cost, o.total_payable
  FROM public.orders AS o
  WHERE o.id = ANY (p_order_ids);

  UPDATE public.orders SET trip_id = v_trip_id WHERE id = ANY (p_order_ids);

  FOR v_order IN SELECT id FROM public.orders WHERE id = ANY (p_order_ids) ORDER BY created_at LOOP
    PERFORM public.build_delivery_stops_for_order(v_trip_id, v_order.id);
  END LOOP;

  PERFORM public.sequence_delivery_trip(v_trip_id);

  INSERT INTO public.trip_events (trip_id, actor_id, event_type, detail)
  VALUES (
    v_trip_id, NULL, 'trip_created',
    jsonb_build_object(
      'source', 'auto_dispatch',
      'order_ids', to_jsonb(p_order_ids),
      'eligible_rider_count', jsonb_array_length(v_eligible),
      'total_cod', v_trip_cod,
      'max_pin_km', v_max_pin_km
    )
  );

  RETURN public.trip_summary_json(v_trip_id);
END;
$$;

REVOKE ALL ON FUNCTION public.system_create_delivery_trip(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.system_create_delivery_trip(uuid[]) TO service_role;

-- ----------------------------------------------------------------------------
-- system_expire_unclaimed_trips (service_role): cancel open trips nobody
-- claimed within the expiry window and SPLIT their orders back into the
-- legacy single-order pool (auto_batch_excluded = true, pool push pending)
-- instead of backing off and re-bundling them. Replaces the 019 two-
-- argument overload, which is dropped below.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.system_expire_unclaimed_trips(integer, integer);

CREATE OR REPLACE FUNCTION public.system_expire_unclaimed_trips(p_expiry_minutes integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trip record;
  v_expired uuid[] := '{}'::uuid[];
BEGIN
  FOR v_trip IN
    SELECT t.id
    FROM public.delivery_trips AS t
    WHERE t.status = 'open'
      AND t.rider_id IS NULL
      AND t.created_at <= now() - (GREATEST(COALESCE(p_expiry_minutes, 15), 1)::text || ' minutes')::interval
      AND NOT EXISTS (
        SELECT 1 FROM public.delivery_stops AS s
        WHERE s.trip_id = t.id AND s.status = 'completed'
      )
    ORDER BY t.created_at ASC
    FOR UPDATE OF t SKIP LOCKED
  LOOP
    INSERT INTO public.trip_events (trip_id, actor_id, event_type, detail)
    VALUES (v_trip.id, NULL, 'trip_auto_expired', '{}'::jsonb);

    UPDATE public.orders
    SET trip_id = NULL,
        rider_id = NULL,
        pool_notified_at = NULL,
        auto_batch_available_at = NULL,
        auto_batch_excluded = true
    WHERE trip_id = v_trip.id
      AND status IN ('confirmed', 'preparing', 'ready_for_pickup');

    DELETE FROM public.trip_orders WHERE trip_id = v_trip.id;
    DELETE FROM public.delivery_stops WHERE trip_id = v_trip.id;

    UPDATE public.delivery_trips
    SET status = 'cancelled', rider_id = NULL, completed_at = now()
    WHERE id = v_trip.id;

    v_expired := array_append(v_expired, v_trip.id);
  END LOOP;

  RETURN jsonb_build_object(
    'expired_count', COALESCE(cardinality(v_expired), 0),
    'trip_ids', COALESCE(to_jsonb(v_expired), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.system_expire_unclaimed_trips(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.system_expire_unclaimed_trips(integer) TO service_role;

-- Retire the backoff setting: expiry now splits immediately (see above).
ALTER TABLE public.automation_settings DROP COLUMN IF EXISTS retry_backoff_minutes;

COMMENT ON FUNCTION public.system_expire_unclaimed_trips(integer) IS
  'Expires unclaimed open trips and splits orders into the legacy pool (migration 021). service_role only.';

