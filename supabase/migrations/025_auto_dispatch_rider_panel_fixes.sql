-- ============================================================================
-- Migration: 025_auto_dispatch_rider_panel_fixes.sql
-- Rider-panel + auto-dispatch integration fixes found in audit:
--
-- 1. Trip orders leaked into the legacy single-order pool:
--    get_available_rider_orders() (007) never filtered trip_id, so orders
--    bundled into an open trip ALSO appeared as individual pool cards, and
--    claim_order_by_rider() (005) let a rider steal one order out of a
--    trip, stranding the rest. The pool RPC now excludes trip orders; the
--    claim RPC rejects trip orders, riders with an active trip, and
--    off-duty riders at the database level (not just in the UI action).
-- 2. get_open_trips() returned every open trip to every rider. It now
--    returns only trips THIS rider could claim right now: on duty, no
--    active orders, no active trip, COD headroom for that trip, and not
--    past the unclaimed expiry while automation is enabled.
-- 3. get_eligible_rider_ids_for_cod() was service_role-only, so the
--    admin-session outbox drain (Admin Run-now fallback, 024) could not
--    look up eligible riders. It now also allows signed-in admins
--    (auth.uid() present + is_admin()); service_role/postgres callers
--    (uid NULL) are unchanged, riders are rejected.
-- 4. auto_dispatch_outbox (023) had no API-role access, so admin-session
--    drains could not read/stamp queued pushes. Admins (is_admin()) can
--    now SELECT/UPDATE it under RLS; riders/anon get nothing.
--
-- Run after 024_auto_dispatch_admin_fallback.sql. Idempotent.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1a. Legacy pool: never list orders that belong to a trip.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_available_rider_orders()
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
    SELECT 1
    FROM public.profiles
    WHERE id = v_uid
      AND role = 'rider'
      AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(order_row ORDER BY created_at ASC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      jsonb_build_object(
        'id', o.id,
        'order_number', o.order_number,
        'status', o.status,
        'created_at', o.created_at,
        'total_payable', o.total_payable,
        'distance_km', o.distance_km,
        'delivery_address', o.delivery_address,
        'customer_name', o.customer_name,
        'customer_phone', o.customer_phone,
        'delivery_lat', o.delivery_lat,
        'delivery_lng', o.delivery_lng,
        'zone_name', COALESCE(z.name, 'Zone'),
        'hub_lat', z.hub_lat,
        'hub_lng', z.hub_lng,
        'item_count', COALESCE(item_stats.item_count, 0),
        'pickup_stops', COALESCE(stop_stats.stops, '[]'::jsonb),
        'items', COALESCE(item_stats.items, '[]'::jsonb)
      ) AS order_row,
      o.created_at
    FROM public.orders AS o
    LEFT JOIN public.zones AS z ON z.id = o.zone_id
    LEFT JOIN LATERAL (
      SELECT
        COUNT(*)::integer AS item_count,
        COALESCE(
          jsonb_agg(
            jsonb_build_object(
              'name', oi.product_name_snapshot,
              'quantity', oi.quantity
            )
            ORDER BY oi.id
          ),
          '[]'::jsonb
        ) AS items
      FROM public.order_items AS oi
      WHERE oi.order_id = o.id
    ) AS item_stats ON true
    LEFT JOIN LATERAL (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'kind', stop.kind,
            'label', stop.label,
            'area', stop.area,
            'phone', stop.phone,
            'lat', stop.lat,
            'lng', stop.lng,
            'items', stop.items
          )
          ORDER BY stop.kind DESC, stop.label ASC
        ),
        '[]'::jsonb
      ) AS stops
      FROM (
        SELECT
          CASE WHEN grouped.source_type = 'own' THEN 'hub' ELSE 'supplier' END AS kind,
          CASE
            WHEN grouped.source_type = 'own' THEN 'Zingo Central Hub'
            ELSE COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup')
          END AS label,
          CASE
            WHEN grouped.source_type = 'own' THEN 'Collect packed own-stock items'
            ELSE NULLIF(btrim(s.area), '')
          END AS area,
          CASE
            WHEN grouped.source_type = 'own' THEN NULL
            ELSE NULLIF(btrim(s.phone), '')
          END AS phone,
          CASE
            WHEN grouped.source_type = 'own' THEN z2.hub_lat
            ELSE s.lat
          END AS lat,
          CASE
            WHEN grouped.source_type = 'own' THEN z2.hub_lng
            ELSE s.lng
          END AS lng,
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'name', oi.product_name_snapshot,
                'quantity', grouped.quantity
              )
              ORDER BY oi.product_name_snapshot
            ),
            '[]'::jsonb
          ) AS items
        FROM (
          SELECT
            t.source_type,
            t.supplier_id,
            t.order_item_id,
            SUM(t.quantity)::integer AS quantity
          FROM public.fulfillment_tasks AS t
          WHERE t.order_id = o.id
          GROUP BY t.source_type, t.supplier_id, t.order_item_id
        ) AS grouped
        JOIN public.order_items AS oi ON oi.id = grouped.order_item_id
        LEFT JOIN public.suppliers AS s ON s.id = grouped.supplier_id
        LEFT JOIN public.zones AS z2 ON z2.id = o.zone_id
        GROUP BY
          grouped.source_type,
          COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup'),
          NULLIF(btrim(s.area), ''),
          NULLIF(btrim(s.phone), ''),
          z2.hub_lat,
          z2.hub_lng,
          s.lat,
          s.lng
      ) AS stop
    ) AS stop_stats ON true
    WHERE o.rider_id IS NULL
      AND o.trip_id IS NULL
      AND o.status IN ('confirmed', 'preparing', 'ready_for_pickup')
  ) AS orders;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_available_rider_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_available_rider_orders() TO authenticated;

-- ----------------------------------------------------------------------------
-- 1b. Legacy single claim: trip orders, active-trip riders, and off-duty
--     riders are rejected in the database, not only in the server action.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_order_by_rider(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_active_count integer;
  v_outstanding numeric(10, 2);
  v_updated_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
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

  -- Serialize claims per rider to enforce limits safely.
  PERFORM 1 FROM public.profiles WHERE id = v_uid FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND COALESCE(is_available, true) = false
  ) THEN
    RAISE EXCEPTION 'You are off duty. Turn on availability to claim orders.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.delivery_trips
    WHERE rider_id = v_uid AND status IN ('claimed', 'in_progress')
  ) THEN
    RAISE EXCEPTION 'Finish your active trip before claiming a single order.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_active_count
  FROM public.orders
  WHERE rider_id = v_uid
    AND status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery');

  IF v_active_count >= 2 THEN
    RAISE EXCEPTION 'You already have 2 active orders. Complete one before claiming another.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(GREATEST(collected_amount - deposited_amount, 0)), 0)
  INTO v_outstanding
  FROM public.cod_ledger
  WHERE rider_id = v_uid
    AND status = 'pending_deposit';

  IF v_outstanding >= 5000 THEN
    RAISE EXCEPTION 'Cash limit reached: deposit ৳% before claiming another order.', v_outstanding
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.trip_id IS NOT NULL THEN
    RAISE EXCEPTION 'This order is part of a delivery trip. Claim the trip instead.'
      USING ERRCODE = '22023';
  END IF;

  IF v_order.rider_id IS NOT NULL THEN
    RAISE EXCEPTION 'This order was already claimed by another rider.'
      USING ERRCODE = '22023';
  END IF;

  IF v_order.status NOT IN ('confirmed', 'preparing', 'ready_for_pickup') THEN
    RAISE EXCEPTION 'This order is no longer available to claim.'
      USING ERRCODE = '22023';
  END IF;

  IF (v_outstanding + v_order.total_payable) > 5000 THEN
    RAISE EXCEPTION 'Claiming this order would exceed the ৳5,000 cash limit. Deposit cash first.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET rider_id = v_uid
  WHERE id = p_order_id
    AND rider_id IS NULL
    AND status IN ('confirmed', 'preparing', 'ready_for_pickup')
  RETURNING id INTO v_updated_id;

  IF v_updated_id IS NULL THEN
    RAISE EXCEPTION 'This order was already claimed by another rider.'
      USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'claimed_by', v_uid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_order_by_rider(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_order_by_rider(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Open trips the calling rider could actually claim right now.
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
  v_profile public.profiles%ROWTYPE;
  v_outstanding numeric(10, 2) := 0;
  v_settings public.automation_settings%ROWTYPE;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR v_profile.role <> 'rider' OR NOT v_profile.is_active THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  -- Trips never mix with legacy claims and need COD headroom: a rider who
  -- is off duty, already carrying orders/a trip, or at the cash limit
  -- cannot claim any trip, so the pool is empty for them.
  IF COALESCE(v_profile.is_available, true) = false THEN
    RETURN '[]'::jsonb;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.orders
    WHERE rider_id = v_uid
      AND status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery')
  ) OR EXISTS (
    SELECT 1 FROM public.delivery_trips
    WHERE rider_id = v_uid AND status IN ('claimed', 'in_progress')
  ) THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(SUM(GREATEST(collected_amount - deposited_amount, 0)), 0)
  INTO v_outstanding
  FROM public.cod_ledger
  WHERE rider_id = v_uid AND status = 'pending_deposit';

  SELECT * INTO v_settings FROM public.automation_settings WHERE id = 1;

  SELECT COALESCE(jsonb_agg(public.trip_summary_json(t.id) ORDER BY t.created_at ASC), '[]'::jsonb)
  INTO v_result
  FROM public.delivery_trips AS t
  WHERE t.status = 'open'
    AND t.rider_id IS NULL
    -- Past the unclaimed expiry the engine splits the trip within a
    -- minute; do not offer it in between (only while automation runs).
    AND NOT (
      COALESCE(v_settings.enabled, false)
      AND t.created_at <= now() - (GREATEST(COALESCE(v_settings.unclaimed_expiry_minutes, 15), 1)::text || ' minutes')::interval
    )
    AND v_outstanding + COALESCE((
      SELECT SUM(ds.cod_amount)
      FROM public.delivery_stops AS ds
      WHERE ds.trip_id = t.id AND ds.kind = 'delivery'
        AND ds.status IN ('pending', 'arrived')
    ), 0) <= 5000;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_open_trips() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_open_trips() TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Eligible-rider lookup: service_role (uid NULL) unchanged; signed-in
--    admins allowed so the admin-session outbox drain works; other
--    authenticated users rejected.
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
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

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

REVOKE ALL ON FUNCTION public.get_eligible_rider_ids_for_cod(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_eligible_rider_ids_for_cod(numeric) TO service_role, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Outbox admin access for admin-session drains (guarded: no-op until
--    migration 023 has created the table).
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.auto_dispatch_outbox') IS NOT NULL THEN
    GRANT SELECT, UPDATE ON public.auto_dispatch_outbox TO authenticated;

    DROP POLICY IF EXISTS auto_dispatch_outbox_admin_select ON public.auto_dispatch_outbox;
    CREATE POLICY auto_dispatch_outbox_admin_select
      ON public.auto_dispatch_outbox FOR SELECT TO authenticated
      USING (public.is_admin());

    DROP POLICY IF EXISTS auto_dispatch_outbox_admin_update ON public.auto_dispatch_outbox;
    CREATE POLICY auto_dispatch_outbox_admin_update
      ON public.auto_dispatch_outbox FOR UPDATE TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END;
$$;

COMMENT ON FUNCTION public.get_open_trips() IS
  'Open trips the calling rider could claim now (migration 025): on duty, no active orders/trip, COD headroom, not past expiry.';
COMMENT ON FUNCTION public.get_eligible_rider_ids_for_cod(numeric) IS
  'Riders who could claim p_cod COD now. service_role/postgres, or a signed-in admin (migration 025); riders rejected.';
