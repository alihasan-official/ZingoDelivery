-- ============================================================================
-- ZingoDelivery v3.0 — Live rider tracking
-- Migration: 006_live_tracking.sql
--
-- Adds:
--   * orders.rider_lat / rider_lng / rider_location_updated_at
--   * update_rider_location(order, lat, lng) — rider-only GPS heartbeat
--   * get_live_order_tracking(phone, order_number) — customer-only snapshot
--
-- Privacy: the customer snapshot only contains the zone hub, the customer's
-- own delivery point, and the assigned rider's name/phone/last position.
-- Supplier names, supplier phones, purchase costs, margins, and own-vs-
-- supplier sourcing are never returned.
--
-- Run after 005_rider_dispatch_pool.sql. Idempotent.
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS rider_lat double precision,
  ADD COLUMN IF NOT EXISTS rider_lng double precision,
  ADD COLUMN IF NOT EXISTS rider_location_updated_at timestamptz;

-- ----------------------------------------------------------------------------
-- update_rider_location
-- Called by the rider PWA every few seconds while one or more orders are
-- active. Rejects suspended riders, unassigned orders, and inactive statuses.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.update_rider_location(
  uuid,
  double precision,
  double precision
);
DROP FUNCTION IF EXISTS public.update_rider_location(
  uuid,
  double precision,
  double precision,
  double precision
);

CREATE OR REPLACE FUNCTION public.update_rider_location(
  p_order_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_heading double precision DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF p_lat IS NULL
     OR p_lng IS NULL
     OR p_lat < -90
     OR p_lat > 90
     OR p_lng < -180
     OR p_lng > 180 THEN
    RAISE EXCEPTION 'Invalid rider location' USING ERRCODE = '22023';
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

  UPDATE public.orders
  SET
    rider_lat = p_lat,
    rider_lng = p_lng,
    rider_location_updated_at = now()
  WHERE id = p_order_id
    AND rider_id = v_uid
    AND status IN (
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'out_for_delivery'
    )
  RETURNING * INTO v_order;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This order is not assigned to you or is no longer active'
      USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'status', v_order.status,
    'rider_lat', v_order.rider_lat,
    'rider_lng', v_order.rider_lng,
    'updated_at', v_order.rider_location_updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_rider_location(uuid, double precision, double precision, double precision)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_rider_location(uuid, double precision, double precision, double precision)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- get_live_order_tracking
-- Returns the live map snapshot for the signed-in customer who owns the order.
-- The phone + order number pair is required (same pair shown on the customer's
-- order page), and ownership is re-checked against auth.uid() so the values
-- cannot be used to enumerate other customers' orders.
--
-- DROP first: an older hosted version used different argument names, and
-- CREATE OR REPLACE cannot rename input parameters.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_live_order_tracking(text, text);

CREATE OR REPLACE FUNCTION public.get_live_order_tracking(
  p_phone text,
  p_order_number text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_phone text := btrim(COALESCE(p_phone, ''));
  v_order_number text := btrim(COALESCE(p_order_number, ''));
  v_result jsonb;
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
    'rider_name', r.full_name,
    'rider_phone', r.phone,
    'rider_assigned', o.rider_id IS NOT NULL,
    'rider_lat', o.rider_lat,
    'rider_lng', o.rider_lng,
    'rider_location_updated_at', o.rider_location_updated_at,
    'created_at', o.created_at,
    'delivered_at', o.delivered_at
  )
  INTO v_result
  FROM public.orders AS o
  LEFT JOIN public.zones AS z ON z.id = o.zone_id
  LEFT JOIN public.profiles AS r ON r.id = o.rider_id
  WHERE o.order_number = v_order_number
    AND o.customer_phone = v_phone
    AND (o.customer_id = v_uid OR public.is_admin());

  IF v_result IS NULL THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_live_order_tracking(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_live_order_tracking(text, text) TO authenticated;
