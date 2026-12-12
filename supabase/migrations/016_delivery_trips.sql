-- ============================================================================
-- Migration: 016_delivery_trips.sql
-- Foodpanda-style delivery trips: multiple orders grouped into one rider run
-- with a unified, sequenced stop list (shared physical pickup stops + one
-- delivery stop per order).
--
-- Adds:
--   * delivery_trips / trip_orders / delivery_stops / trip_stop_orders /
--     trip_events, and orders.trip_id (rider_id retained for compatibility)
--   * create_delivery_trip (admin), claim_delivery_trip (rider),
--     get_open_trips, get_rider_active_trip, complete_trip_stop,
--     add_order_to_trip, remove_order_from_trip, cancel_delivery_trip,
--     get_admin_trip_board
--   * Deterministic server-side stop sequencing (nearest neighbour with
--     pickup-before-delivery precedence, Haversine road estimate, service
--     allowances) re-run after every completion
--   * Sync triggers so legacy single-order flows (014 pickup ticks,
--     mark_order_picked_up, complete_rider_delivery) stay consistent with
--     trip stop state
--
-- Security: RPCs derive the rider from auth.uid(); customers get NO direct
-- access to trip tables (tracking stays a privacy-safe projection in 018).
-- All statements are idempotent. Run after 015_push_subscriptions.sql.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.delivery_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open'
    CONSTRAINT delivery_trips_status_check CHECK (
      status IN ('open', 'claimed', 'in_progress', 'completed', 'cancelled', 'partial')
    ),
  zone_id uuid REFERENCES public.zones (id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  route_version integer NOT NULL DEFAULT 1 CHECK (route_version >= 1),
  estimated_distance_km numeric(8, 2),
  estimated_duration_min integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS trip_id uuid REFERENCES public.delivery_trips (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.trip_orders (
  trip_id uuid NOT NULL REFERENCES public.delivery_trips (id) ON DELETE CASCADE,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders (id) ON DELETE CASCADE,
  rider_cost_snapshot numeric(10, 2) NOT NULL DEFAULT 0,
  cod_snapshot numeric(10, 2) NOT NULL DEFAULT 0,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, order_id)
);

CREATE TABLE IF NOT EXISTS public.delivery_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.delivery_trips (id) ON DELETE CASCADE,
  kind text NOT NULL
    CONSTRAINT delivery_stops_kind_check CHECK (kind IN ('pickup', 'delivery')),
  stop_key text NOT NULL,
  label text NOT NULL,
  address text,
  area text,
  phone text,
  lat double precision,
  lng double precision,
  order_id uuid REFERENCES public.orders (id) ON DELETE CASCADE,
  cod_amount numeric(10, 2),
  sequence integer NOT NULL DEFAULT 0,
  sequence_locked boolean NOT NULL DEFAULT false,
  distance_from_prev_km numeric(8, 2),
  eta_minutes integer,
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT delivery_stops_status_check CHECK (
      status IN ('pending', 'arrived', 'completed', 'failed', 'skipped')
    ),
  completion_key uuid,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delivery_stops_order_kind_check CHECK (
    (kind = 'delivery' AND order_id IS NOT NULL)
    OR (kind = 'pickup' AND order_id IS NULL)
  ),
  CONSTRAINT delivery_stops_cod_check CHECK (
    (kind = 'delivery' AND cod_amount IS NOT NULL)
    OR (kind = 'pickup' AND cod_amount IS NULL)
  ),
  CONSTRAINT delivery_stops_lat_range CHECK (
    lat IS NULL OR lat BETWEEN -90 AND 90
  ),
  CONSTRAINT delivery_stops_lng_range CHECK (
    lng IS NULL OR lng BETWEEN -180 AND 180
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS delivery_stops_pickup_unique
  ON public.delivery_stops (trip_id, stop_key)
  WHERE kind = 'pickup';

CREATE UNIQUE INDEX IF NOT EXISTS delivery_stops_delivery_unique
  ON public.delivery_stops (order_id)
  WHERE kind = 'delivery' AND order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_stops_trip_sequence
  ON public.delivery_stops (trip_id, sequence);

CREATE INDEX IF NOT EXISTS idx_delivery_trips_rider_status
  ON public.delivery_trips (rider_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_delivery_trips_open
  ON public.delivery_trips (status, created_at ASC)
  WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_orders_trip_id
  ON public.orders (trip_id);

CREATE TABLE IF NOT EXISTS public.trip_stop_orders (
  stop_id uuid NOT NULL REFERENCES public.delivery_stops (id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY (stop_id, order_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_stop_orders_order
  ON public.trip_stop_orders (order_id);

CREATE TABLE IF NOT EXISTS public.trip_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.delivery_trips (id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders (id) ON DELETE SET NULL,
  stop_id uuid REFERENCES public.delivery_stops (id) ON DELETE SET NULL,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  event_type text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_events_trip_created
  ON public.trip_events (trip_id, created_at);

-- ----------------------------------------------------------------------------
-- RLS: direct access is read-only and scoped to the owning rider / admins.
-- All writes go through SECURITY DEFINER RPCs below. Customers never read
-- trip tables directly.
-- ----------------------------------------------------------------------------
ALTER TABLE public.delivery_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_stop_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.delivery_trips FROM PUBLIC, anon;
REVOKE ALL ON public.trip_orders FROM PUBLIC, anon;
REVOKE ALL ON public.delivery_stops FROM PUBLIC, anon;
REVOKE ALL ON public.trip_stop_orders FROM PUBLIC, anon;
REVOKE ALL ON public.trip_events FROM PUBLIC, anon;

GRANT SELECT ON public.delivery_trips TO authenticated;
GRANT SELECT ON public.trip_orders TO authenticated;
GRANT SELECT ON public.delivery_stops TO authenticated;
GRANT SELECT ON public.trip_stop_orders TO authenticated;
GRANT SELECT ON public.trip_events TO authenticated;

DROP POLICY IF EXISTS delivery_trips_select_own_admin ON public.delivery_trips;
CREATE POLICY delivery_trips_select_own_admin ON public.delivery_trips
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS trip_orders_select_own_admin ON public.trip_orders;
CREATE POLICY trip_orders_select_own_admin ON public.trip_orders
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.delivery_trips AS t
      WHERE t.id = trip_orders.trip_id AND t.rider_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS delivery_stops_select_own_admin ON public.delivery_stops;
CREATE POLICY delivery_stops_select_own_admin ON public.delivery_stops
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.delivery_trips AS t
      WHERE t.id = delivery_stops.trip_id AND t.rider_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS trip_stop_orders_select_own_admin ON public.trip_stop_orders;
CREATE POLICY trip_stop_orders_select_own_admin ON public.trip_stop_orders
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.delivery_stops AS s
      JOIN public.delivery_trips AS t ON t.id = s.trip_id
      WHERE s.id = trip_stop_orders.stop_id AND t.rider_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS trip_events_select_own_admin ON public.trip_events;
CREATE POLICY trip_events_select_own_admin ON public.trip_events
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.delivery_trips AS t
      WHERE t.id = trip_events.trip_id AND t.rider_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- Internal: build (or reuse) the physical stops for one order inside a trip.
-- Shared hub/supplier stops are created once and linked to every order that
-- collects there. Internal only: invoked by SECURITY DEFINER trip RPCs.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.build_delivery_stops_for_order(
  p_trip_id uuid,
  p_order_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Physical pickup stops from fulfilment grouping (shared across orders).
  INSERT INTO public.delivery_stops (
    trip_id, kind, stop_key, label, address, area, phone, lat, lng, order_id, status
  )
  SELECT
    p_trip_id,
    'pickup',
    CASE WHEN t.source_type = 'own' THEN 'hub' ELSE 'supplier:' || t.supplier_id::text END,
    CASE
      WHEN t.source_type = 'own' THEN 'Zingo Central Hub'
      ELSE COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup')
    END,
    CASE
      WHEN t.source_type = 'own' THEN 'Zingo Central Hub — ' || COALESCE(z.name, 'Zone')
      ELSE COALESCE(NULLIF(btrim(s.area), ''), 'Supplier location')
    END,
    CASE WHEN t.source_type = 'own' THEN NULL ELSE NULLIF(btrim(s.area), '') END,
    CASE WHEN t.source_type = 'own' THEN NULL ELSE NULLIF(btrim(s.phone), '') END,
    CASE WHEN t.source_type = 'own' THEN z.hub_lat ELSE s.lat END,
    CASE WHEN t.source_type = 'own' THEN z.hub_lng ELSE s.lng END,
    NULL,
    'pending'
  FROM public.fulfillment_tasks AS t
  LEFT JOIN public.suppliers AS s ON s.id = t.supplier_id
  LEFT JOIN public.zones AS z ON z.id = v_order.zone_id
  WHERE t.order_id = p_order_id
  GROUP BY
    CASE WHEN t.source_type = 'own' THEN 'hub' ELSE 'supplier:' || t.supplier_id::text END,
    t.source_type, t.supplier_id, s.name, s.area, s.phone, s.lat, s.lng,
    z.name, z.hub_lat, z.hub_lng
  ON CONFLICT (trip_id, stop_key) WHERE kind = 'pickup' DO NOTHING;

  -- Link this order to each of its pickup stops with an item snapshot.
  INSERT INTO public.trip_stop_orders (stop_id, order_id, items)
  SELECT
    ds.id,
    p_order_id,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('name', grouped.product_name_snapshot, 'quantity', grouped.qty)
        ORDER BY grouped.product_name_snapshot
      )
      FROM (
        SELECT oi.product_name_snapshot, SUM(t.quantity)::integer AS qty
        FROM public.fulfillment_tasks AS t
        JOIN public.order_items AS oi ON oi.id = t.order_item_id
        WHERE t.order_id = p_order_id
          AND CASE WHEN t.source_type = 'own' THEN 'hub' ELSE 'supplier:' || t.supplier_id::text END = ds.stop_key
        GROUP BY oi.product_name_snapshot
      ) AS grouped
    ), '[]'::jsonb)
  FROM public.delivery_stops AS ds
  WHERE ds.trip_id = p_trip_id
    AND ds.kind = 'pickup'
    AND EXISTS (
      SELECT 1 FROM public.fulfillment_tasks AS t
      WHERE t.order_id = p_order_id
        AND CASE WHEN t.source_type = 'own' THEN 'hub' ELSE 'supplier:' || t.supplier_id::text END = ds.stop_key
    )
  ON CONFLICT (stop_id, order_id) DO UPDATE SET items = EXCLUDED.items;

  -- Fallback: an order with no fulfilment tasks still collects at the hub.
  IF NOT EXISTS (
    SELECT 1 FROM public.trip_stop_orders WHERE order_id = p_order_id
  ) THEN
    INSERT INTO public.delivery_stops (
      trip_id, kind, stop_key, label, address, area, phone, lat, lng, order_id, status
    )
    SELECT
      p_trip_id, 'pickup', 'hub', 'Zingo Central Hub',
      'Zingo Central Hub — ' || COALESCE(z.name, 'Zone'),
      NULL, NULL, z.hub_lat, z.hub_lng, NULL, 'pending'
    FROM public.zones AS z
    WHERE z.id = v_order.zone_id
    ON CONFLICT (trip_id, stop_key) WHERE kind = 'pickup' DO NOTHING;

    INSERT INTO public.trip_stop_orders (stop_id, order_id, items)
    SELECT
      ds.id,
      p_order_id,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('name', oi.product_name_snapshot, 'quantity', oi.quantity)
          ORDER BY oi.product_name_snapshot
        )
        FROM public.order_items AS oi
        WHERE oi.order_id = p_order_id
      ), '[]'::jsonb)
    FROM public.delivery_stops AS ds
    WHERE ds.trip_id = p_trip_id AND ds.kind = 'pickup' AND ds.stop_key = 'hub'
    ON CONFLICT (stop_id, order_id) DO UPDATE SET items = EXCLUDED.items;
  END IF;

  -- One delivery stop per order.
  INSERT INTO public.delivery_stops (
    trip_id, kind, stop_key, label, address, area, phone, lat, lng, order_id, cod_amount, status
  )
  VALUES (
    p_trip_id,
    'delivery',
    'customer:' || p_order_id::text,
    v_order.customer_name,
    v_order.delivery_address,
    NULL,
    v_order.customer_phone,
    v_order.delivery_lat,
    v_order.delivery_lng,
    p_order_id,
    v_order.total_payable,
    'pending'
  )
  ON CONFLICT (order_id) WHERE kind = 'delivery' AND order_id IS NOT NULL DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.build_delivery_stops_for_order(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Internal: deterministic nearest-neighbour sequencing of the remaining
-- (non-completed) stops. A delivery stop is only eligible once every pickup
-- stop linked to its order has been placed or completed. Start point: last
-- completed stop, else the rider's fresh location, else the zone hub.
-- Distances are road estimates (Haversine x 1.35, your existing rule) at an
-- assumed 25 km/h plus service allowances (pickup 3 min, delivery 2 min).
-- Skipped entirely when an admin has locked any stop's sequence.
-- ----------------------------------------------------------------------------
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
    RETURN;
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
      AND updated_at >= now() - interval '15 minutes';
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

-- ----------------------------------------------------------------------------
-- Internal: compact trip summary used by the rider pool and admin board.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trip_summary_json(p_trip_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trip public.delivery_trips%ROWTYPE;
  v_result jsonb;
BEGIN
  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = p_trip_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'id', v_trip.id,
    'status', v_trip.status,
    'rider_id', v_trip.rider_id,
    'zone_name', COALESCE(z.name, 'Zone'),
    'created_at', v_trip.created_at,
    'claimed_at', v_trip.claimed_at,
    'estimated_distance_km', COALESCE(v_trip.estimated_distance_km, 0),
    'estimated_duration_min', v_trip.estimated_duration_min,
    'order_count', (
      SELECT COUNT(*)::integer FROM public.trip_orders WHERE trip_id = v_trip.id
    ),
    'stop_count', (
      SELECT COUNT(*)::integer FROM public.delivery_stops WHERE trip_id = v_trip.id
    ),
    'pending_stop_count', (
      SELECT COUNT(*)::integer FROM public.delivery_stops
      WHERE trip_id = v_trip.id AND status IN ('pending', 'arrived')
    ),
    'total_cod', COALESCE((
      SELECT SUM(ds.cod_amount) FROM public.delivery_stops AS ds
      WHERE ds.trip_id = v_trip.id AND ds.kind = 'delivery'
        AND ds.status IN ('pending', 'arrived')
    ), 0),
    'total_payout', COALESCE((
      SELECT SUM(to2.rider_cost_snapshot) FROM public.trip_orders AS to2
      WHERE to2.trip_id = v_trip.id
    ), 0),
    'orders', COALESCE((
      SELECT jsonb_agg(ord ORDER BY ord.created_at ASC)
      FROM (
        SELECT
          o.id,
          o.order_number,
          o.status,
          o.created_at,
          o.total_payable,
          o.distance_km,
          o.customer_name,
          o.delivery_address,
          o.delivery_lat,
          o.delivery_lng,
          (SELECT COUNT(*)::integer
             FROM public.order_items AS oi WHERE oi.order_id = o.id) AS item_count,
          (SELECT COUNT(DISTINCT ds.stop_key)::integer
             FROM public.delivery_stops AS ds
             JOIN public.trip_stop_orders AS tso ON tso.stop_id = ds.id
             WHERE tso.order_id = o.id AND ds.kind = 'pickup') AS pickup_stop_count
        FROM public.trip_orders AS to2
        JOIN public.orders AS o ON o.id = to2.order_id
        WHERE to2.trip_id = v_trip.id
      ) AS ord
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM public.delivery_trips AS t
  LEFT JOIN public.zones AS z ON z.id = t.zone_id
  WHERE t.id = v_trip.id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.trip_summary_json(uuid) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- create_delivery_trip (admin): group 1-3 claimable orders in one zone into
-- an open trip in the rider pool. Delivery pins must be within 6 km of each
-- other (when both are pinned) so a batch stays a sensible single run.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_delivery_trip(p_order_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_zone_id uuid;
  v_distinct_count integer;
  v_order record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_order_ids IS NULL OR cardinality(p_order_ids) = 0 THEN
    RAISE EXCEPTION 'Select at least one order for this trip' USING ERRCODE = '22023';
  END IF;

  IF cardinality(p_order_ids) > 3 THEN
    RAISE EXCEPTION 'A trip can contain at most 3 orders' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(DISTINCT x)::integer INTO v_distinct_count FROM unnest(p_order_ids) AS x;
  IF v_distinct_count <> cardinality(p_order_ids) THEN
    RAISE EXCEPTION 'Duplicate orders cannot be added to one trip' USING ERRCODE = '22023';
  END IF;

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
      AND status NOT IN ('confirmed', 'preparing', 'ready_for_pickup')
  ) THEN
    RAISE EXCEPTION 'Only confirmed, preparing, or ready orders can be grouped into a trip'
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

  INSERT INTO public.delivery_trips (rider_id, status, zone_id, created_by)
  VALUES (NULL, 'open', v_zone_id, v_uid)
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
  VALUES (v_trip_id, v_uid, 'trip_created',
          jsonb_build_object('order_ids', to_jsonb(p_order_ids)));

  RETURN public.trip_summary_json(v_trip_id);
END;
$$;

REVOKE ALL ON FUNCTION public.create_delivery_trip(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_delivery_trip(uuid[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- claim_delivery_trip (rider): atomic trip claim. The rider must have no
-- other active orders (trips never mix with legacy single-order claims),
-- be available, and stay within the ৳5,000 undeposited-cash limit including
-- this trip's COD.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_delivery_trip(p_trip_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_trip public.delivery_trips%ROWTYPE;
  v_active_count integer;
  v_outstanding numeric(10, 2);
  v_trip_cod numeric(10, 2);
  v_updated integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_trip_id IS NULL THEN
    RAISE EXCEPTION 'Trip id is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_profile.role <> 'rider' OR NOT v_profile.is_active THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_profile.is_available, true) = false THEN
    RAISE EXCEPTION 'You are off duty. Turn on availability to claim trips.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*)::integer INTO v_active_count
  FROM public.orders
  WHERE rider_id = v_uid
    AND status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery');

  IF v_active_count > 0 THEN
    RAISE EXCEPTION 'Finish your current delivery before claiming a trip.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = p_trip_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_trip.rider_id IS NOT NULL OR v_trip.status <> 'open' THEN
    RAISE EXCEPTION 'This trip was already claimed by another rider.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(GREATEST(collected_amount - deposited_amount, 0)), 0)
  INTO v_outstanding
  FROM public.cod_ledger
  WHERE rider_id = v_uid AND status = 'pending_deposit';

  SELECT COALESCE(SUM(o.total_payable), 0) INTO v_trip_cod
  FROM public.orders AS o
  JOIN public.trip_orders AS t ON t.order_id = o.id
  WHERE t.trip_id = p_trip_id;

  IF (v_outstanding + v_trip_cod) > 5000 THEN
    RAISE EXCEPTION 'This trip would exceed the ৳5,000 cash limit. Deposit cash first.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.orders AS o
    JOIN public.trip_orders AS t ON t.order_id = o.id
    WHERE t.trip_id = p_trip_id
      AND (o.rider_id IS NOT NULL OR o.trip_id IS DISTINCT FROM p_trip_id
           OR o.status NOT IN ('confirmed', 'preparing', 'ready_for_pickup'))
  ) THEN
    RAISE EXCEPTION 'This trip is no longer available to claim.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.delivery_trips
  SET rider_id = v_uid, status = 'claimed', claimed_at = now()
  WHERE id = p_trip_id AND rider_id IS NULL AND status = 'open';

  UPDATE public.orders
  SET rider_id = v_uid
  WHERE trip_id = p_trip_id
    AND rider_id IS NULL
    AND status IN ('confirmed', 'preparing', 'ready_for_pickup');
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 0 THEN
    RAISE EXCEPTION 'This trip was already claimed by another rider.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.trip_events (trip_id, actor_id, event_type, detail)
  VALUES (p_trip_id, v_uid, 'trip_claimed', jsonb_build_object('orders', v_updated));

  PERFORM public.sequence_delivery_trip(p_trip_id);

  RETURN public.trip_summary_json(p_trip_id);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_delivery_trip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_delivery_trip(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- get_open_trips (rider): unclaimed trips available in the pool.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_open_trips()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'rider' AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(public.trip_summary_json(t.id) ORDER BY t.created_at ASC), '[]'::jsonb)
  INTO v_result
  FROM public.delivery_trips AS t
  WHERE t.status = 'open' AND t.rider_id IS NULL;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_open_trips() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_open_trips() TO authenticated;

-- ----------------------------------------------------------------------------
-- get_rider_active_trip (rider): the rider's claimed/in-progress trip with
-- ordered stops. Pending/arrived stops come first by sequence, completed
-- stops after by completion time. Delivery stops that are still waiting on
-- pickups carry a locked_reason instead of a complete action.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_rider_active_trip()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_trip public.delivery_trips%ROWTYPE;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'rider' AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_trip
  FROM public.delivery_trips
  WHERE rider_id = v_uid AND status IN ('claimed', 'in_progress')
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'id', v_trip.id,
    'status', v_trip.status,
    'zone_name', COALESCE(z.name, 'Zone'),
    'created_at', v_trip.created_at,
    'claimed_at', v_trip.claimed_at,
    'estimated_distance_km', COALESCE(v_trip.estimated_distance_km, 0),
    'estimated_duration_min', v_trip.estimated_duration_min,
    'total_cod_remaining', COALESCE((
      SELECT SUM(ds.cod_amount) FROM public.delivery_stops AS ds
      WHERE ds.trip_id = v_trip.id AND ds.kind = 'delivery'
        AND ds.status IN ('pending', 'arrived')
    ), 0),
    'total_payout', COALESCE((
      SELECT SUM(t.rider_cost_snapshot) FROM public.trip_orders AS t
      WHERE t.trip_id = v_trip.id
    ), 0),
    'orders', COALESCE((
      SELECT jsonb_agg(ord ORDER BY ord.created_at ASC)
      FROM (
        SELECT
          o.id, o.order_number, o.status, o.created_at,
          o.total_payable, o.rider_cost, o.distance_km,
          o.customer_name, o.customer_phone, o.delivery_address,
          o.delivery_lat, o.delivery_lng
        FROM public.trip_orders AS t
        JOIN public.orders AS o ON o.id = t.order_id
        WHERE t.trip_id = v_trip.id
      ) AS ord
    ), '[]'::jsonb),
    'stops', COALESCE((
      SELECT jsonb_agg(stop_row ORDER BY stop_row.sort_group, stop_row.sort_key, stop_row.sort_at)
      FROM (
        SELECT
          CASE WHEN s.status IN ('pending', 'arrived') THEN 0 ELSE 1 END AS sort_group,
          CASE WHEN s.status IN ('pending', 'arrived') THEN s.sequence ELSE 0 END AS sort_key,
          COALESCE(s.completed_at, s.created_at) AS sort_at,
          jsonb_build_object(
            'id', s.id,
            'kind', s.kind,
            'stop_key', s.stop_key,
            'label', s.label,
            'address', s.address,
            'area', s.area,
            'phone', s.phone,
            'lat', s.lat,
            'lng', s.lng,
            'sequence', s.sequence,
            'status', s.status,
            'eta_minutes', s.eta_minutes,
            'distance_from_prev_km', COALESCE(s.distance_from_prev_km, 0),
            'cod_amount', s.cod_amount,
            'completed_at', s.completed_at,
            'is_next', (
              s.status IN ('pending', 'arrived')
              AND s.sequence = (
                SELECT MIN(s2.sequence) FROM public.delivery_stops AS s2
                WHERE s2.trip_id = v_trip.id AND s2.status IN ('pending', 'arrived')
              )
            ),
            'locked_reason', CASE
              WHEN s.kind = 'delivery' AND s.status IN ('pending', 'arrived')
                AND EXISTS (
                  SELECT 1
                  FROM public.trip_stop_orders AS tso
                  JOIN public.delivery_stops AS ps ON ps.id = tso.stop_id
                  WHERE tso.order_id = s.order_id
                    AND ps.kind = 'pickup'
                    AND ps.status NOT IN ('completed', 'skipped')
                )
              THEN 'Collect every pickup stop for this order first'
              ELSE NULL
            END,
            'orders', CASE
              WHEN s.kind = 'pickup' THEN COALESCE((
                SELECT jsonb_agg(linked ORDER BY linked.order_number ASC)
                FROM (
                  SELECT o.order_number, tso.order_id, tso.items
                  FROM public.trip_stop_orders AS tso
                  JOIN public.orders AS o ON o.id = tso.order_id
                  WHERE tso.stop_id = s.id
                ) AS linked
              ), '[]'::jsonb)
              ELSE COALESCE((
                SELECT jsonb_agg(linked ORDER BY linked.order_number ASC)
                FROM (
                  SELECT
                    o.order_number,
                    o.id AS order_id,
                    COALESCE((
                      SELECT jsonb_agg(
                        jsonb_build_object('name', oi.product_name_snapshot, 'quantity', oi.quantity)
                        ORDER BY oi.product_name_snapshot
                      )
                      FROM public.order_items AS oi WHERE oi.order_id = o.id
                    ), '[]'::jsonb) AS items
                  FROM public.orders AS o
                  WHERE o.id = s.order_id
                ) AS linked
              ), '[]'::jsonb)
            END
          ) AS stop_json
        FROM public.delivery_stops AS s
        WHERE s.trip_id = v_trip.id
      ) AS stop_row(sort_group, sort_key, sort_at, stop_json)
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM public.delivery_trips AS t
  LEFT JOIN public.zones AS z ON z.id = t.zone_id
  WHERE t.id = v_trip.id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_rider_active_trip() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_active_trip() TO authenticated;

-- ----------------------------------------------------------------------------
-- complete_trip_stop (rider): one idempotent action per stop.
-- Pickup completion mirrors into rider_pickup_completions via trigger and,
-- when an order's last pickup finishes while it is ready_for_pickup, moves
-- that order to out_for_delivery. Delivery completion performs the same
-- settlement as complete_rider_delivery (stock deduction, delivered status,
-- COD ledger) with the amount read server-side from the locked order row —
-- the client never sends money.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.complete_trip_stop(
  p_stop_id uuid,
  p_completion_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stop public.delivery_stops%ROWTYPE;
  v_trip public.delivery_trips%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_linked_order record;
  v_trip_id uuid;
  v_remaining integer;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_stop_id IS NULL OR p_completion_key IS NULL THEN
    RAISE EXCEPTION 'Stop and completion key are required' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'rider' AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  SELECT trip_id INTO v_trip_id FROM public.delivery_stops WHERE id = p_stop_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stop not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = v_trip_id FOR UPDATE;
  SELECT * INTO v_stop FROM public.delivery_stops WHERE id = p_stop_id FOR UPDATE;

  IF v_trip.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'This trip is not assigned to you' USING ERRCODE = '42501';
  END IF;

  IF v_trip.status NOT IN ('claimed', 'in_progress') THEN
    RAISE EXCEPTION 'This trip is no longer active' USING ERRCODE = '22023';
  END IF;

  IF v_stop.completed_at IS NOT NULL THEN
    IF v_stop.completion_key IS NOT DISTINCT FROM p_completion_key THEN
      RETURN jsonb_build_object(
        'stop_id', v_stop.id,
        'status', v_stop.status,
        'trip_id', v_trip.id,
        'trip_status', v_trip.status,
        'idempotent_replay', true
      );
    END IF;
    RAISE EXCEPTION 'This stop was already completed' USING ERRCODE = '22023';
  END IF;

  IF v_stop.status NOT IN ('pending', 'arrived') THEN
    RAISE EXCEPTION 'This stop can no longer be completed' USING ERRCODE = '22023';
  END IF;

  -- Precedence: a delivery waits for every pickup stop of its order.
  IF v_stop.kind = 'delivery' AND EXISTS (
    SELECT 1
    FROM public.trip_stop_orders AS tso
    JOIN public.delivery_stops AS ps ON ps.id = tso.stop_id
    WHERE tso.order_id = v_stop.order_id
      AND ps.kind = 'pickup'
      AND ps.status NOT IN ('completed', 'skipped')
  ) THEN
    RAISE EXCEPTION 'Collect every pickup stop for this order first'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.delivery_stops
  SET status = 'completed',
      completed_at = now(),
      completion_key = p_completion_key
  WHERE id = v_stop.id
  RETURNING * INTO v_stop;

  UPDATE public.delivery_trips
  SET status = 'in_progress',
      started_at = COALESCE(started_at, now())
  WHERE id = v_trip.id AND status = 'claimed';

  v_result := jsonb_build_object(
    'stop_id', v_stop.id,
    'status', 'completed',
    'kind', v_stop.kind,
    'trip_id', v_trip.id
  );

  IF v_stop.kind = 'pickup' THEN
    -- Move each fully-collected order that is ready onto the road.
    FOR v_linked_order IN
      SELECT tso.order_id
      FROM public.trip_stop_orders AS tso
      WHERE tso.stop_id = v_stop.id
    LOOP
      SELECT * INTO v_order FROM public.orders WHERE id = v_linked_order.order_id FOR UPDATE;
      IF FOUND AND v_order.status = 'ready_for_pickup' AND NOT EXISTS (
        SELECT 1
        FROM public.trip_stop_orders AS tso2
        JOIN public.delivery_stops AS ps ON ps.id = tso2.stop_id
        WHERE tso2.order_id = v_order.id
          AND ps.kind = 'pickup'
          AND ps.status NOT IN ('completed', 'skipped')
      ) THEN
        UPDATE public.orders
        SET status = 'out_for_delivery'
        WHERE id = v_order.id;
      END IF;
    END LOOP;
  ELSE
    SELECT * INTO v_order FROM public.orders WHERE id = v_stop.order_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_order.rider_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'You are not assigned to this order' USING ERRCODE = '42501';
    END IF;

    IF v_order.status <> 'out_for_delivery' THEN
      RAISE EXCEPTION 'Order is not out for delivery' USING ERRCODE = '22023';
    END IF;

    -- Settlement identical to complete_rider_delivery (001).
    UPDATE public.inventory_sources AS s
    SET stock_qty = GREATEST(s.stock_qty - task.qty, 0),
        reserved_qty = GREATEST(s.reserved_qty - task.qty, 0),
        updated_at = now()
    FROM (
      SELECT inventory_source_id, SUM(quantity)::integer AS qty
      FROM public.fulfillment_tasks
      WHERE order_id = v_order.id AND inventory_source_id IS NOT NULL
      GROUP BY inventory_source_id
    ) AS task
    WHERE s.id = task.inventory_source_id;

    UPDATE public.orders
    SET status = 'delivered',
        payment_status = 'collected_by_rider',
        delivered_at = now()
    WHERE id = v_order.id;

    INSERT INTO public.cod_ledger (
      order_id, rider_id, expected_amount, collected_amount, deposited_amount, status
    )
    VALUES (
      v_order.id, v_uid, v_order.total_payable, v_order.total_payable, 0, 'pending_deposit'
    )
    ON CONFLICT (order_id) DO NOTHING;

    UPDATE public.delivery_stops
    SET cod_amount = v_order.total_payable
    WHERE id = v_stop.id;

    v_result := v_result || jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'order_status', 'delivered',
      'collected_amount', v_order.total_payable
    );
  END IF;

  INSERT INTO public.trip_events (trip_id, order_id, stop_id, actor_id, event_type, detail)
  VALUES (
    v_trip.id,
    CASE WHEN v_stop.kind = 'delivery' THEN v_stop.order_id ELSE NULL END,
    v_stop.id,
    v_uid,
    'stop_completed',
    jsonb_build_object('kind', v_stop.kind, 'stop_key', v_stop.stop_key)
  );

  SELECT COUNT(*)::integer INTO v_remaining
  FROM public.delivery_stops
  WHERE trip_id = v_trip.id AND status IN ('pending', 'arrived');

  IF v_remaining = 0 THEN
    UPDATE public.delivery_trips
    SET status = CASE
          WHEN EXISTS (
            SELECT 1 FROM public.delivery_stops
            WHERE trip_id = v_trip.id AND status IN ('failed', 'skipped')
          ) THEN 'partial'
          ELSE 'completed'
        END,
        completed_at = now()
    WHERE id = v_trip.id
    RETURNING status INTO v_trip.status;
  ELSE
    PERFORM public.sequence_delivery_trip(v_trip.id);
    SELECT status INTO v_trip.status FROM public.delivery_trips WHERE id = v_trip.id;
  END IF;

  RETURN v_result || jsonb_build_object('trip_status', v_trip.status);
END;
$$;

REVOKE ALL ON FUNCTION public.complete_trip_stop(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_trip_stop(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- add_order_to_trip: admin, or the rider who owns the trip. Enforces the
-- same grouping constraints as creation (max 3 orders, one zone, nearby
-- delivery pins, COD limit for a claimed trip).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_order_to_trip(p_trip_id uuid, p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_trip public.delivery_trips%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_is_admin boolean := false;
  v_count integer;
  v_outstanding numeric(10, 2);
  v_trip_cod numeric(10, 2);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.is_admin();

  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = p_trip_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_admin AND v_trip.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'This trip is not assigned to you' USING ERRCODE = '42501';
  END IF;

  IF v_trip.status NOT IN ('open', 'claimed', 'in_progress') THEN
    RAISE EXCEPTION 'This trip can no longer accept orders' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*)::integer INTO v_count
  FROM public.trip_orders WHERE trip_id = p_trip_id;

  IF v_count >= 3 THEN
    RAISE EXCEPTION 'A trip can contain at most 3 orders' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.trip_id IS NOT NULL OR v_order.status NOT IN ('confirmed', 'preparing', 'ready_for_pickup') THEN
    RAISE EXCEPTION 'This order is no longer available to add to a trip' USING ERRCODE = '22023';
  END IF;

  IF v_trip.rider_id IS NULL AND v_order.rider_id IS NOT NULL THEN
    RAISE EXCEPTION 'This order is already assigned to a rider' USING ERRCODE = '22023';
  END IF;

  IF v_trip.rider_id IS NOT NULL AND v_order.rider_id IS DISTINCT FROM v_trip.rider_id
     AND v_order.rider_id IS NOT NULL THEN
    RAISE EXCEPTION 'This order is already assigned to a rider' USING ERRCODE = '22023';
  END IF;

  IF v_trip.zone_id IS NOT NULL AND v_order.zone_id IS DISTINCT FROM v_trip.zone_id THEN
    RAISE EXCEPTION 'Orders in one trip must be in the same zone' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.trip_orders AS t
    JOIN public.orders AS o ON o.id = t.order_id
    WHERE t.trip_id = p_trip_id
      AND o.delivery_lat IS NOT NULL AND o.delivery_lng IS NOT NULL
      AND v_order.delivery_lat IS NOT NULL AND v_order.delivery_lng IS NOT NULL
      AND public.haversine_km(o.delivery_lat, o.delivery_lng, v_order.delivery_lat, v_order.delivery_lng) > 6
  ) THEN
    RAISE EXCEPTION 'Delivery addresses are too far apart for one trip (6 km max)'
      USING ERRCODE = '22023';
  END IF;

  IF v_trip.rider_id IS NOT NULL THEN
    SELECT COALESCE(SUM(GREATEST(collected_amount - deposited_amount, 0)), 0)
    INTO v_outstanding
    FROM public.cod_ledger
    WHERE rider_id = v_trip.rider_id AND status = 'pending_deposit';

    SELECT COALESCE(SUM(o.total_payable), 0) INTO v_trip_cod
    FROM public.orders AS o
    JOIN public.trip_orders AS t ON t.order_id = o.id
    WHERE t.trip_id = p_trip_id;

    IF (v_outstanding + v_trip_cod + v_order.total_payable) > 5000 THEN
      RAISE EXCEPTION 'This trip would exceed the ৳5,000 cash limit. Deposit cash first.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.trip_orders (trip_id, order_id, rider_cost_snapshot, cod_snapshot)
  VALUES (p_trip_id, p_order_id, v_order.rider_cost, v_order.total_payable);

  UPDATE public.orders
  SET trip_id = p_trip_id,
      rider_id = COALESCE(rider_id, v_trip.rider_id)
  WHERE id = p_order_id;

  PERFORM public.build_delivery_stops_for_order(p_trip_id, p_order_id);
  PERFORM public.sequence_delivery_trip(p_trip_id);

  INSERT INTO public.trip_events (trip_id, order_id, actor_id, event_type, detail)
  VALUES (p_trip_id, p_order_id, v_uid, 'order_added', '{}'::jsonb);

  RETURN public.trip_summary_json(p_trip_id);
END;
$$;

REVOKE ALL ON FUNCTION public.add_order_to_trip(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_order_to_trip(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- remove_order_from_trip: only before any of the order's pickup stops is
-- completed. Deletes its delivery stop and orphaned pickup stops.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.remove_order_from_trip(p_trip_id uuid, p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_trip public.delivery_trips%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_is_admin boolean := false;
  v_remaining integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.is_admin();

  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = p_trip_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_admin AND v_trip.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'This trip is not assigned to you' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.trip_id IS DISTINCT FROM p_trip_id THEN
    RAISE EXCEPTION 'This order is not part of this trip' USING ERRCODE = '22023';
  END IF;

  IF v_order.status IN ('out_for_delivery', 'delivered', 'cancelled') THEN
    RAISE EXCEPTION 'This order can no longer be removed from the trip'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.trip_stop_orders AS tso
    JOIN public.delivery_stops AS ps ON ps.id = tso.stop_id
    WHERE tso.order_id = p_order_id
      AND ps.kind = 'pickup'
      AND ps.status = 'completed'
  ) THEN
    RAISE EXCEPTION 'Pickup already started for this order — finish or cancel the trip instead'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.trip_events (trip_id, order_id, actor_id, event_type, detail)
  VALUES (p_trip_id, p_order_id, v_uid, 'order_removed', '{}'::jsonb);

  DELETE FROM public.delivery_stops
  WHERE trip_id = p_trip_id AND kind = 'delivery' AND order_id = p_order_id;

  DELETE FROM public.trip_stop_orders
  WHERE order_id = p_order_id AND stop_id IN (
    SELECT id FROM public.delivery_stops WHERE trip_id = p_trip_id
  );

  DELETE FROM public.delivery_stops AS ds
  WHERE ds.trip_id = p_trip_id AND ds.kind = 'pickup'
    AND NOT EXISTS (
      SELECT 1 FROM public.trip_stop_orders AS tso WHERE tso.stop_id = ds.id
    );

  DELETE FROM public.trip_orders WHERE trip_id = p_trip_id AND order_id = p_order_id;

  UPDATE public.orders
  SET trip_id = NULL, rider_id = NULL
  WHERE id = p_order_id;

  SELECT COUNT(*)::integer INTO v_remaining
  FROM public.trip_orders WHERE trip_id = p_trip_id;

  IF v_remaining = 0 THEN
    UPDATE public.delivery_trips
    SET status = 'cancelled', rider_id = NULL, completed_at = now()
    WHERE id = p_trip_id;
  ELSE
    PERFORM public.sequence_delivery_trip(p_trip_id);
  END IF;

  RETURN jsonb_build_object(
    'trip_id', p_trip_id,
    'order_id', p_order_id,
    'removed', true,
    'remaining_orders', v_remaining
  );
END;
$$;

REVOKE ALL ON FUNCTION public.remove_order_from_trip(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_order_from_trip(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- cancel_delivery_trip: admin or owning rider, only before any stop is
-- completed. Releases every order back to the pool.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_delivery_trip(p_trip_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_trip public.delivery_trips%ROWTYPE;
  v_is_admin boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.is_admin();

  SELECT * INTO v_trip FROM public.delivery_trips WHERE id = p_trip_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_admin AND v_trip.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'This trip is not assigned to you' USING ERRCODE = '42501';
  END IF;

  IF v_trip.status IN ('completed', 'partial', 'cancelled') THEN
    RAISE EXCEPTION 'This trip can no longer be cancelled' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.delivery_stops
    WHERE trip_id = p_trip_id AND status = 'completed'
  ) THEN
    RAISE EXCEPTION 'Pickup or delivery already started — this trip cannot be cancelled'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.trip_events (trip_id, actor_id, event_type, detail)
  VALUES (p_trip_id, v_uid, 'trip_cancelled', '{}'::jsonb);

  UPDATE public.orders
  SET trip_id = NULL, rider_id = NULL
  WHERE trip_id = p_trip_id
    AND status IN ('confirmed', 'preparing', 'ready_for_pickup');

  DELETE FROM public.trip_orders WHERE trip_id = p_trip_id;
  DELETE FROM public.delivery_stops WHERE trip_id = p_trip_id;

  UPDATE public.delivery_trips
  SET status = 'cancelled', rider_id = NULL, completed_at = now()
  WHERE id = p_trip_id;

  RETURN jsonb_build_object('trip_id', p_trip_id, 'status', 'cancelled');
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_delivery_trip(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_delivery_trip(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- get_admin_trip_board (admin): ready unassigned orders + open/active trips.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_admin_trip_board()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'ready_orders', COALESCE((
      SELECT jsonb_agg(ord ORDER BY ord.created_at ASC)
      FROM (
        SELECT
          o.id, o.order_number, o.status, o.created_at,
          o.total_payable, o.distance_km,
          o.customer_name, o.delivery_address, o.zone_id,
          COALESCE(z.name, 'Zone') AS zone_name,
          (SELECT COUNT(*)::integer
             FROM public.order_items AS oi WHERE oi.order_id = o.id) AS item_count,
          (SELECT COUNT(DISTINCT CASE WHEN t.source_type = 'own' THEN 'hub' ELSE 'supplier:' || t.supplier_id::text END)::integer
             FROM public.fulfillment_tasks AS t WHERE t.order_id = o.id) AS pickup_stop_count
        FROM public.orders AS o
        LEFT JOIN public.zones AS z ON z.id = o.zone_id
        WHERE o.rider_id IS NULL
          AND o.trip_id IS NULL
          AND o.status IN ('confirmed', 'preparing', 'ready_for_pickup')
      ) AS ord
    ), '[]'::jsonb),
    'open_trips', COALESCE((
      SELECT jsonb_agg(public.trip_summary_json(t.id) ORDER BY t.created_at ASC)
      FROM public.delivery_trips AS t
      WHERE t.status = 'open'
    ), '[]'::jsonb),
    'active_trips', COALESCE((
      SELECT jsonb_agg(summary || jsonb_build_object(
        'rider_name', p.full_name,
        'rider_phone', p.phone
      ) ORDER BY summary ->> 'created_at' ASC)
      FROM public.delivery_trips AS t
      JOIN public.profiles AS p ON p.id = t.rider_id
      CROSS JOIN LATERAL (SELECT public.trip_summary_json(t.id) AS summary) AS s
      WHERE t.status IN ('claimed', 'in_progress')
    ), '[]'::jsonb)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_trip_board() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_trip_board() TO authenticated;

-- ----------------------------------------------------------------------------
-- Sync triggers: keep trip stops, 014 pickup ticks, and order status in
-- agreement no matter which entry path (trip RPC or legacy RPC) acted.
-- ----------------------------------------------------------------------------

-- Trip pickup stop completed -> mirror tick rows for every linked order.
CREATE OR REPLACE FUNCTION public.sync_pickup_ticks_from_trip_stop()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rider uuid;
BEGIN
  IF NEW.kind <> 'pickup' OR NEW.completed_at IS NULL OR OLD.completed_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT rider_id INTO v_rider FROM public.delivery_trips WHERE id = NEW.trip_id;
  IF v_rider IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.rider_pickup_completions (order_id, rider_id, stop_key, completed_at)
  SELECT tso.order_id, v_rider, NEW.stop_key, NEW.completed_at
  FROM public.trip_stop_orders AS tso
  WHERE tso.stop_id = NEW.id
  ON CONFLICT (order_id, stop_key)
  DO UPDATE SET rider_id = EXCLUDED.rider_id, completed_at = EXCLUDED.completed_at;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS delivery_stops_sync_pickup_ticks ON public.delivery_stops;
CREATE TRIGGER delivery_stops_sync_pickup_ticks
  AFTER UPDATE OF completed_at ON public.delivery_stops
  FOR EACH ROW EXECUTE FUNCTION public.sync_pickup_ticks_from_trip_stop();

-- Legacy pickup tick -> complete the shared trip stop once every linked
-- order has ticked it; unticking reopens the stop (unless an order is
-- already on the road, in which case pickup state is frozen).
CREATE OR REPLACE FUNCTION public.sync_trip_stop_from_pickup_tick()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order_id uuid := COALESCE(NEW.order_id, OLD.order_id);
  v_stop_key text := COALESCE(NEW.stop_key, OLD.stop_key);
  v_trip_id uuid;
  v_stop public.delivery_stops%ROWTYPE;
BEGIN
  SELECT trip_id INTO v_trip_id FROM public.orders WHERE id = v_order_id;
  IF v_trip_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT * INTO v_stop
  FROM public.delivery_stops
  WHERE trip_id = v_trip_id AND kind = 'pickup' AND stop_key = v_stop_key;

  IF NOT FOUND THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' OR NEW.completed_at IS NULL THEN
    IF v_stop.status = 'completed' AND NOT EXISTS (
      SELECT 1
      FROM public.trip_stop_orders AS tso
      JOIN public.orders AS o ON o.id = tso.order_id
      WHERE tso.stop_id = v_stop.id
        AND o.status IN ('out_for_delivery', 'delivered')
    ) THEN
      UPDATE public.delivery_stops
      SET status = 'pending', completed_at = NULL, completion_key = NULL
      WHERE id = v_stop.id;
    END IF;
  ELSE
    IF v_stop.status <> 'completed' AND NOT EXISTS (
      SELECT 1
      FROM public.trip_stop_orders AS tso
      WHERE tso.stop_id = v_stop.id
        AND NOT EXISTS (
          SELECT 1 FROM public.rider_pickup_completions AS c
          WHERE c.order_id = tso.order_id
            AND c.stop_key = v_stop_key
            AND c.completed_at IS NOT NULL
        )
    ) THEN
      UPDATE public.delivery_stops
      SET status = 'completed', completed_at = COALESCE(v_stop.completed_at, now())
      WHERE id = v_stop.id;
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS rider_pickup_completions_sync_trip_stop ON public.rider_pickup_completions;
CREATE TRIGGER rider_pickup_completions_sync_trip_stop
  AFTER INSERT OR UPDATE OR DELETE ON public.rider_pickup_completions
  FOR EACH ROW EXECUTE FUNCTION public.sync_trip_stop_from_pickup_tick();

-- Legacy order transitions -> trip stop / trip completion sync.
CREATE OR REPLACE FUNCTION public.sync_trip_stops_from_order_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.trip_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'out_for_delivery' AND OLD.status IS DISTINCT FROM 'out_for_delivery' THEN
    UPDATE public.delivery_stops
    SET status = 'completed', completed_at = COALESCE(completed_at, now())
    WHERE id IN (
      SELECT stop_id FROM public.trip_stop_orders WHERE order_id = NEW.id
    )
      AND status IN ('pending', 'arrived');
  END IF;

  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' THEN
    UPDATE public.delivery_stops
    SET status = 'completed', completed_at = COALESCE(completed_at, now())
    WHERE order_id = NEW.id AND kind = 'delivery' AND status IN ('pending', 'arrived');

    IF NOT EXISTS (
      SELECT 1 FROM public.delivery_stops
      WHERE trip_id = NEW.trip_id AND status IN ('pending', 'arrived')
    ) THEN
      UPDATE public.delivery_trips
      SET status = CASE
            WHEN EXISTS (
              SELECT 1 FROM public.delivery_stops
              WHERE trip_id = NEW.trip_id AND status IN ('failed', 'skipped')
            ) THEN 'partial'
            ELSE 'completed'
          END,
          completed_at = COALESCE(completed_at, now())
      WHERE id = NEW.trip_id AND status IN ('claimed', 'in_progress');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_sync_trip_stops ON public.orders;
CREATE TRIGGER orders_sync_trip_stops
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.sync_trip_stops_from_order_status();

COMMENT ON TABLE public.delivery_trips IS
  'One rider run grouping 1-3 orders into a sequenced physical stop list (migration 016).';
COMMENT ON TABLE public.delivery_stops IS
  'Rider execution stops: shared physical pickup stops plus one delivery stop per order.';






