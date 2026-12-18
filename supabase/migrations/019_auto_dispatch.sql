-- ============================================================================
-- Migration: 019_auto_dispatch.sql
-- Fully automatic trip creation on top of migration 016.
--
-- A server-side engine (app/api/cron/auto-dispatch, run every minute) calls
-- the service_role-only RPCs here to:
--   * expire unclaimed open trips and release their orders (with backoff)
--   * list ready orders that have waited out the batching window
--   * check which riders could claim a trip of a given COD total
--   * create trips directly (same validations as create_delivery_trip, but
--     ready_for_pickup orders only, minimum 2 orders, COD within the limit
--     and at least one eligible rider)
-- Lone orders are never tripped by automation: they stay in the legacy
-- single-order pool (005). Manual admin trip creation (016) is unchanged.
--
-- Adds orders.ready_at (stamped by trigger when an order becomes
-- ready_for_pickup), orders.pool_notified_at, orders.auto_batch_available_at,
-- the automation_settings singleton (kill switch + timings, starts DISABLED)
-- and the automation_runs audit log.
--
-- All statements are idempotent. Run after 018_trip_tracking_eta.sql.
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS ready_at timestamptz,
  ADD COLUMN IF NOT EXISTS pool_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS auto_batch_available_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_orders_auto_dispatch_candidates
  ON public.orders (zone_id, ready_at)
  WHERE status = 'ready_for_pickup' AND rider_id IS NULL AND trip_id IS NULL;

-- Stamp ready_at whenever an order enters/leaves ready_for_pickup. Covers
-- both admin paths (markReadyForPickup and advanceTask) plus direct SQL.
CREATE OR REPLACE FUNCTION public.set_order_ready_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'ready_for_pickup'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'ready_for_pickup') THEN
    NEW.ready_at := now();
  ELSIF NEW.status <> 'ready_for_pickup' THEN
    NEW.ready_at := NULL;
    NEW.pool_notified_at := NULL;
    NEW.auto_batch_available_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_set_ready_at ON public.orders;
CREATE TRIGGER orders_set_ready_at
  BEFORE INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_order_ready_at();

-- Backfill orders that are already ready when this migration runs.
-- orders has no updated_at column (001); use the latest ready_for_pickup
-- status event (recorded since 009) as the ready time, else created_at.
UPDATE public.orders AS o
SET ready_at = COALESCE(
  (
    SELECT MAX(e.created_at)
    FROM public.order_status_events AS e
    WHERE e.order_id = o.id
      AND e.to_status = 'ready_for_pickup'
  ),
  o.created_at
)
WHERE o.status = 'ready_for_pickup' AND o.ready_at IS NULL;

CREATE TABLE IF NOT EXISTS public.automation_settings (
  id integer PRIMARY KEY CONSTRAINT automation_settings_singleton CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  wait_minutes integer NOT NULL DEFAULT 5
    CONSTRAINT automation_settings_wait_check CHECK (wait_minutes BETWEEN 0 AND 120),
  max_orders integer NOT NULL DEFAULT 3
    CONSTRAINT automation_settings_max_orders_check CHECK (max_orders BETWEEN 1 AND 3),
  max_pin_km numeric(6, 2) NOT NULL DEFAULT 6
    CONSTRAINT automation_settings_pin_check CHECK (max_pin_km > 0 AND max_pin_km <= 50),
  unclaimed_expiry_minutes integer NOT NULL DEFAULT 15
    CONSTRAINT automation_settings_expiry_check CHECK (unclaimed_expiry_minutes BETWEEN 1 AND 1440),
  retry_backoff_minutes integer NOT NULL DEFAULT 10
    CONSTRAINT automation_settings_backoff_check CHECK (retry_backoff_minutes BETWEEN 0 AND 1440),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.automation_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL
    CONSTRAINT automation_runs_source_check CHECK (source IN ('cron', 'admin')),
  status text NOT NULL DEFAULT 'running'
    CONSTRAINT automation_runs_status_check CHECK (
      status IN ('running', 'completed', 'failed', 'skipped')
    ),
  candidates_count integer NOT NULL DEFAULT 0,
  trips_created integer NOT NULL DEFAULT 0,
  expired_count integer NOT NULL DEFAULT 0,
  held_count integer NOT NULL DEFAULT 0,
  singles_notified integer NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

-- At most one engine run at a time (cron vs admin Run-now races).
CREATE UNIQUE INDEX IF NOT EXISTS automation_runs_one_running
  ON public.automation_runs ((1))
  WHERE status = 'running';

CREATE INDEX IF NOT EXISTS idx_automation_runs_started
  ON public.automation_runs (started_at DESC);

ALTER TABLE public.automation_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.automation_settings FROM PUBLIC, anon;
REVOKE ALL ON public.automation_runs FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON public.automation_settings TO authenticated;
GRANT SELECT ON public.automation_runs TO authenticated;
GRANT ALL ON public.automation_settings TO service_role;
GRANT ALL ON public.automation_runs TO service_role;

DROP POLICY IF EXISTS automation_settings_admin_select ON public.automation_settings;
CREATE POLICY automation_settings_admin_select ON public.automation_settings
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS automation_settings_admin_update ON public.automation_settings;
CREATE POLICY automation_settings_admin_update ON public.automation_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS automation_runs_admin_select ON public.automation_runs;
CREATE POLICY automation_runs_admin_select ON public.automation_runs
  FOR SELECT TO authenticated
  USING (public.is_admin());

COMMENT ON TABLE public.automation_settings IS
  'Auto-dispatch singleton config (migration 019). enabled=false is the kill switch.';
COMMENT ON TABLE public.automation_runs IS
  'Audit log of auto-dispatch engine runs (migration 019), one running at a time.';

-- ----------------------------------------------------------------------------
-- get_eligible_rider_ids_for_cod (service_role): riders who could claim a
-- trip carrying p_cod of COD right now — active, available, no active
-- orders or trip, and outstanding + new COD within the ৳5,000 limit (the
-- same limit claim_delivery_trip enforces).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_eligible_rider_ids_for_cod(p_cod numeric)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(p.id ORDER BY p.created_at ASC), '[]'::jsonb)
  INTO v_result
  FROM public.profiles AS p
  WHERE p.role = 'rider'
    AND p.is_active
    AND COALESCE(p.is_available, true)
    AND NOT EXISTS (
      SELECT 1 FROM public.orders AS o
      WHERE o.rider_id = p.id
        AND o.status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_trips AS t
      WHERE t.rider_id = p.id AND t.status IN ('claimed', 'in_progress')
    )
    AND (
      COALESCE(p_cod, 0)
      + COALESCE((
          SELECT SUM(GREATEST(c.collected_amount - c.deposited_amount, 0))
          FROM public.cod_ledger AS c
          WHERE c.rider_id = p.id AND c.status = 'pending_deposit'
        ), 0)
    ) <= 5000;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_eligible_rider_ids_for_cod(numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_eligible_rider_ids_for_cod(numeric) TO service_role;

-- ----------------------------------------------------------------------------
-- get_auto_dispatch_candidates (service_role): ready orders that have waited
-- out the settings batching window and are not in backoff. Returns [] when
-- automation is disabled. Oldest first so batches are FIFO-fair.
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
      AND o.ready_at <= now() - (v_settings.wait_minutes::text || ' minutes')::interval
      AND (o.auto_batch_available_at IS NULL OR o.auto_batch_available_at <= now())
  ) AS candidate;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_auto_dispatch_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_auto_dispatch_candidates() TO service_role;

-- ----------------------------------------------------------------------------
-- system_create_delivery_trip (service_role): automatic variant of
-- create_delivery_trip. Same grouping rules (max 3 via settings in the
-- caller, one zone, pins within the settings radius checked by the caller's
-- clustering AND re-checked here against 6 km), stricter readiness
-- (ready_for_pickup only, run-locking order rows FOR UPDATE), batch minimum
-- of 2 orders, total COD within the claim limit, and at least one currently
-- eligible rider. created_by is NULL; the trip_events row records the
-- automatic source for audit.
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

  -- Lock the order rows first so a concurrent manual assign/create waits.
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

  SELECT COUNT(DISTINCT COALESCE(zone_id::text, 'none'))::integer
  INTO v_distinct_count
  FROM public.orders WHERE id = ANY (p_order_ids);

  IF v_distinct_count > 1 THEN
    RAISE EXCEPTION 'Orders in one trip must be in the same zone' USING ERRCODE = '22023';
  END IF;

  SELECT zone_id INTO v_zone_id
  FROM public.orders WHERE id = ANY (p_order_ids) LIMIT 1;

  IF EXISTS (
    SELECT 1
    FROM public.orders AS a
    JOIN public.orders AS b ON b.id > a.id
    WHERE a.id = ANY (p_order_ids) AND b.id = ANY (p_order_ids)
      AND a.delivery_lat IS NOT NULL AND a.delivery_lng IS NOT NULL
      AND b.delivery_lat IS NOT NULL AND b.delivery_lng IS NOT NULL
      AND public.haversine_km(a.delivery_lat, a.delivery_lng, b.delivery_lat, b.delivery_lng) > 6
  ) THEN
    RAISE EXCEPTION 'Delivery addresses are too far apart for one trip (6 km max)'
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
      'total_cod', v_trip_cod
    )
  );

  RETURN public.trip_summary_json(v_trip_id);
END;
$$;

REVOKE ALL ON FUNCTION public.system_create_delivery_trip(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.system_create_delivery_trip(uuid[]) TO service_role;

-- ----------------------------------------------------------------------------
-- system_expire_unclaimed_trips (service_role): cancel open trips nobody
-- claimed within the expiry window and release their orders back to the
-- pool in backoff, so the engine does not immediately re-create and
-- re-push the same trip every minute.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.system_expire_unclaimed_trips(
  p_expiry_minutes integer,
  p_backoff_minutes integer
)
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
        auto_batch_available_at = now() + (GREATEST(COALESCE(p_backoff_minutes, 10), 0)::text || ' minutes')::interval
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

REVOKE ALL ON FUNCTION public.system_expire_unclaimed_trips(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.system_expire_unclaimed_trips(integer, integer) TO service_role;

COMMENT ON FUNCTION public.system_create_delivery_trip(uuid[]) IS
  'Automatic trip creation for the auto-dispatch engine (migration 019). service_role only.';
COMMENT ON FUNCTION public.system_expire_unclaimed_trips(integer, integer) IS
  'Expires unclaimed open trips and releases orders with backoff (migration 019). service_role only.';

