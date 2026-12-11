-- ============================================================================
-- ZingoDelivery v3.0 — Rider location tracking
-- Migration: 008_rider_locations_tracking.sql
--
-- Adds one current-location row per rider and one authenticated heartbeat RPC.
-- The heartbeat derives the rider from auth.uid(), verifies that the rider has
-- at least one actively assigned order, atomically upserts rider_locations,
-- and fans the same coordinates out to the legacy orders.rider_* columns for
-- every eligible assigned order. This lets one GPS stream serve any number of
-- simultaneous deliveries without one RPC call per order.
--
-- The existing update_rider_location(uuid, double precision, double precision)
-- signature is retained as a compatibility wrapper for already-deployed PWA
-- clients. New clients must call the order-independent heartbeat below.
--
-- Customer snapshots continue to use get_live_order_tracking(phone, order
-- number). The snapshot now prefers rider_locations for active orders, falls
-- back to the legacy order coordinates, exposes only the assigned rider_id
-- needed for a filtered Realtime subscription, and never returns supplier or
-- sourcing information.
--
-- Run after 007_rider_route_coordinates.sql. Idempotent and non-destructive:
-- it does not drop orders, profiles, or any existing location history stored
-- on orders.
-- ============================================================================

-- Remove artifacts from an earlier draft of this migration if that draft was
-- ever applied locally. These names are intentionally exact and harmless on a
-- database where the draft was never run.
DROP FUNCTION IF EXISTS public.update_rider_location_order_id_uuid_double_precision_double_precision(uuid, double precision, double precision);
DROP FUNCTION IF EXISTS public.get_rider_location_order_id_uuid(uuid);

CREATE TABLE IF NOT EXISTS public.rider_locations (
  rider_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  accuracy_meters DOUBLE PRECISION CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0),
  heading_degrees DOUBLE PRECISION CHECK (
    heading_degrees IS NULL OR (heading_degrees >= 0 AND heading_degrees <= 360)
  ),
  speed_mps DOUBLE PRECISION CHECK (speed_mps IS NULL OR speed_mps >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  session_id UUID,
  sequence_number BIGINT NOT NULL DEFAULT 0 CHECK (sequence_number >= 0)
);

-- Converge a pre-existing rider_locations table to the expected shape. This
-- covers databases where an earlier draft of this migration (or a manual
-- Table Editor creation) left a table with different column names, e.g.
-- lat/lng instead of latitude/longitude. On a fresh install every statement
-- below is a no-op.
ALTER TABLE public.rider_locations ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
ALTER TABLE public.rider_locations ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
ALTER TABLE public.rider_locations ADD COLUMN IF NOT EXISTS accuracy_meters DOUBLE PRECISION;
ALTER TABLE public.rider_locations ADD COLUMN IF NOT EXISTS heading_degrees DOUBLE PRECISION;
ALTER TABLE public.rider_locations ADD COLUMN IF NOT EXISTS speed_mps DOUBLE PRECISION;
ALTER TABLE public.rider_locations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
ALTER TABLE public.rider_locations ADD COLUMN IF NOT EXISTS session_id UUID;
ALTER TABLE public.rider_locations ADD COLUMN IF NOT EXISTS sequence_number BIGINT NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'rider_locations'
      AND column_name = 'lat'
  ) THEN
    UPDATE public.rider_locations
    SET latitude = lat
    WHERE latitude IS NULL AND lat IS NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'rider_locations'
      AND column_name = 'lng'
  ) THEN
    UPDATE public.rider_locations
    SET longitude = lng
    WHERE longitude IS NULL AND lng IS NOT NULL;
  END IF;
END $$;

ALTER TABLE public.rider_locations DROP COLUMN IF EXISTS lat;
ALTER TABLE public.rider_locations DROP COLUMN IF EXISTS lng;

UPDATE public.rider_locations
SET updated_at = clock_timestamp()
WHERE updated_at IS NULL;

-- Rows that ended up with no coordinates in either naming scheme can never
-- be a usable location; remove those placeholders before enforcing NOT NULL.
DELETE FROM public.rider_locations
WHERE latitude IS NULL OR longitude IS NULL;

ALTER TABLE public.rider_locations
  ALTER COLUMN updated_at SET DEFAULT clock_timestamp(),
  ALTER COLUMN updated_at SET NOT NULL,
  ALTER COLUMN latitude SET NOT NULL,
  ALTER COLUMN longitude SET NOT NULL,
  ALTER COLUMN sequence_number SET DEFAULT 0,
  ALTER COLUMN sequence_number SET NOT NULL;

-- Guarantee the unique rider index that the heartbeat upsert relies on, even
-- if the pre-existing table was created without a primary key.
CREATE UNIQUE INDEX IF NOT EXISTS rider_locations_rider_id_uidx
  ON public.rider_locations (rider_id);

-- The primary key already enforces one row per rider. Remove the redundant
-- exclusion constraint from the earlier draft if present, and add the range
-- constraints to a pre-existing table created by that draft.
ALTER TABLE public.rider_locations
  DROP CONSTRAINT IF EXISTS unique_current_location_per_rider;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rider_locations_latitude_range'
  ) THEN
    ALTER TABLE public.rider_locations
      ADD CONSTRAINT rider_locations_latitude_range
      CHECK (latitude >= -90 AND latitude <= 90);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rider_locations_longitude_range'
  ) THEN
    ALTER TABLE public.rider_locations
      ADD CONSTRAINT rider_locations_longitude_range
      CHECK (longitude >= -180 AND longitude <= 180);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rider_locations_accuracy_nonnegative'
  ) THEN
    ALTER TABLE public.rider_locations
      ADD CONSTRAINT rider_locations_accuracy_nonnegative
      CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rider_locations_heading_range'
  ) THEN
    ALTER TABLE public.rider_locations
      ADD CONSTRAINT rider_locations_heading_range
      CHECK (
        heading_degrees IS NULL
        OR (heading_degrees >= 0 AND heading_degrees <= 360)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rider_locations_speed_nonnegative'
  ) THEN
    ALTER TABLE public.rider_locations
      ADD CONSTRAINT rider_locations_speed_nonnegative
      CHECK (speed_mps IS NULL OR speed_mps >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rider_locations_sequence_nonnegative'
  ) THEN
    ALTER TABLE public.rider_locations
      ADD CONSTRAINT rider_locations_sequence_nonnegative
      CHECK (sequence_number >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS rider_locations_updated_at_idx
  ON public.rider_locations (updated_at DESC);

-- Backfill only the newest legacy coordinate per rider. Orders remain the
-- compatibility/fallback source and are not modified by this migration.
INSERT INTO public.rider_locations (
  rider_id,
  latitude,
  longitude,
  accuracy_meters,
  heading_degrees,
  speed_mps,
  updated_at,
  session_id,
  sequence_number
)
SELECT DISTINCT ON (o.rider_id)
  o.rider_id,
  o.rider_lat,
  o.rider_lng,
  NULL,
  NULL,
  NULL,
  o.rider_location_updated_at,
  NULL,
  0
FROM public.orders AS o
WHERE o.rider_id IS NOT NULL
  AND o.rider_lat IS NOT NULL
  AND o.rider_lng IS NOT NULL
  AND o.rider_location_updated_at IS NOT NULL
  AND o.status IN (
    'confirmed',
    'preparing',
    'ready_for_pickup',
    'out_for_delivery'
  )
ORDER BY o.rider_id, o.rider_location_updated_at DESC
ON CONFLICT (rider_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- update_rider_location: order-independent rider heartbeat
--
-- Identity is never accepted from the client. p_sequence_number is scoped by
-- p_session_id: a new page/session may restart its local sequence, while an
-- older fix from the same session cannot overwrite a newer accepted fix.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_rider_location(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_accuracy_meters DOUBLE PRECISION DEFAULT NULL,
  p_heading_degrees DOUBLE PRECISION DEFAULT NULL,
  p_speed_mps DOUBLE PRECISION DEFAULT NULL,
  p_session_id UUID DEFAULT NULL,
  p_sequence_number BIGINT DEFAULT NULL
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
  bigint
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_rider_location(
  double precision,
  double precision,
  double precision,
  double precision,
  double precision,
  uuid,
  bigint
) TO authenticated;

-- ----------------------------------------------------------------------------
-- Compatibility wrapper for the 006 signature. It validates the specific
-- order, then delegates to the single order-independent heartbeat. New code
-- should not use this overload.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_rider_location(
  p_order_id UUID,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.orders AS o
    WHERE o.id = p_order_id
      AND o.rider_id = v_uid
      AND o.status IN (
        'confirmed',
        'preparing',
        'ready_for_pickup',
        'out_for_delivery'
      )
  ) THEN
    RAISE EXCEPTION 'This order is not assigned to you or is no longer active'
      USING ERRCODE = '22023';
  END IF;

  SELECT public.update_rider_location(p_lat, p_lng) INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_rider_location(
  uuid,
  double precision,
  double precision
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_rider_location(
  uuid,
  double precision,
  double precision
) TO authenticated;

-- ----------------------------------------------------------------------------
-- get_live_order_tracking: authenticated customer/admin snapshot
--
-- rider_id is returned only after the existing phone + order-number +
-- auth.uid() ownership check succeeds. The client uses it solely as the
-- Realtime filter for this order's assigned rider; it is not a credential.
-- ----------------------------------------------------------------------------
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
          'confirmed',
          'preparing',
          'ready_for_pickup',
          'out_for_delivery'
        ) THEN rl.latitude
      END,
      o.rider_lat
    ),
    'rider_lng', COALESCE(
      CASE
        WHEN o.status IN (
          'confirmed',
          'preparing',
          'ready_for_pickup',
          'out_for_delivery'
        ) THEN rl.longitude
      END,
      o.rider_lng
    ),
    'rider_location_updated_at', COALESCE(
      CASE
        WHEN o.status IN (
          'confirmed',
          'preparing',
          'ready_for_pickup',
          'out_for_delivery'
        ) THEN rl.updated_at
      END,
      o.rider_location_updated_at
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

-- ----------------------------------------------------------------------------
-- Direct table access and Realtime authorization
--
-- The SECURITY DEFINER heartbeat performs its own authorization. These RLS
-- policies are the defence-in-depth boundary for direct PostgREST/Realtime
-- reads and writes: a rider can access only their own row, a customer can
-- read only a currently assigned rider for their own active order, and an
-- admin can read operational rows. Anonymous access is never granted.
-- ----------------------------------------------------------------------------
ALTER TABLE public.rider_locations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.rider_locations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.rider_locations TO authenticated;

DROP POLICY IF EXISTS rider_locations_select_own_admin_customer ON public.rider_locations;
CREATE POLICY rider_locations_select_own_admin_customer
  ON public.rider_locations
  FOR SELECT
  TO authenticated
  USING (
    rider_id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.rider_id = rider_locations.rider_id
        AND o.customer_id = auth.uid()
        AND o.status IN (
          'confirmed',
          'preparing',
          'ready_for_pickup',
          'out_for_delivery'
        )
    )
  );

DROP POLICY IF EXISTS rider_locations_insert_own ON public.rider_locations;
CREATE POLICY rider_locations_insert_own
  ON public.rider_locations
  FOR INSERT
  TO authenticated
  WITH CHECK (rider_id = auth.uid());

DROP POLICY IF EXISTS rider_locations_update_own ON public.rider_locations;
CREATE POLICY rider_locations_update_own
  ON public.rider_locations
  FOR UPDATE
  TO authenticated
  USING (rider_id = auth.uid())
  WITH CHECK (rider_id = auth.uid());

-- Direct DELETE is intentionally not granted or permitted by policy.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'rider_locations'
  ) THEN
    ALTER PUBLICATION supabase_realtime
      ADD TABLE public.rider_locations;
  END IF;
END $$;

COMMENT ON TABLE public.rider_locations IS
  'Latest accepted GPS position per rider; one row serves all active assigned orders.';

COMMENT ON FUNCTION public.update_rider_location(
  double precision,
  double precision,
  double precision,
  double precision,
  double precision,
  uuid,
  bigint
) IS
  'Authenticated order-independent rider heartbeat. Derives rider_id from auth.uid(), rejects stale same-session sequences, atomically upserts rider_locations, and fans out to legacy orders.rider_* columns.';

COMMENT ON FUNCTION public.update_rider_location(
  uuid,
  double precision,
  double precision
) IS
  'Compatibility wrapper for the migration 006 order-specific signature. Delegates to the order-independent heartbeat after validating the order assignment.';

COMMENT ON FUNCTION public.get_live_order_tracking(text, text) IS
  'Authenticated owner/admin order tracking snapshot. For active orders it prefers rider_locations and falls back to legacy orders.rider_* coordinates.';
