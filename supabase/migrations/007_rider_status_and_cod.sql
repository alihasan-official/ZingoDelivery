-- ============================================================================
-- ZingoDelivery v3.0 — Rider status transitions, stop coordinates, and COD
-- Migration: 007_rider_status_and_cod.sql
--
-- Adds:
--   * suppliers.lat / suppliers.lng — partner dokan map coordinates
--   * orders.rider_heading          — last reported compass heading
--   * pickup_stops[].lat / lng      — every dispatch payload carries map points
--   * update_rider_location(...)    — now returns { ok, lat, lng, updated_at }
--   * mark_order_picked_up(...)     — rider may start the trip from pending,
--                                     confirmed, preparing or ready_for_pickup
--   * complete_rider_delivery(...)  — idempotent COD ledger upsert
--   * get_available_rider_orders()  — pool orders include stop coordinates
--   * get_rider_my_orders()         — active orders include pending + stop coords
--
-- Privacy: supplier coordinates are returned only to authenticated riders for
-- navigation. Purchase costs, margins and sourcing totals are still excluded.
--
-- Run after 006_live_tracking.sql. Idempotent.
-- ============================================================================

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS rider_lat double precision,
  ADD COLUMN IF NOT EXISTS rider_lng double precision,
  ADD COLUMN IF NOT EXISTS rider_location_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS rider_heading double precision;

-- ----------------------------------------------------------------------------
-- update_rider_location
-- Called by the rider PWA every 4 seconds while one or more orders are active.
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
    rider_heading = CASE
      WHEN p_heading IS NULL OR p_heading < 0 OR p_heading > 360 THEN 0
      ELSE p_heading
    END,
    rider_location_updated_at = now()
  WHERE id = p_order_id
    AND rider_id = v_uid
    AND status IN (
      'pending',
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
    'ok', true,
    'order_id', v_order.id,
    'status', v_order.status,
    'lat', v_order.rider_lat,
    'lng', v_order.rider_lng,
    'heading', v_order.rider_heading,
    'updated_at', v_order.rider_location_updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_rider_location(uuid, double precision, double precision, double precision)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_rider_location(uuid, double precision, double precision, double precision)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- mark_order_picked_up
-- The rider confirms every parcel is in hand and starts the trip. Works from
-- any pre-delivery state so admin-assigned orders never get stuck.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_order_picked_up(p_order_id uuid)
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

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You are not assigned to this order'
      USING ERRCODE = '42501';
  END IF;

  IF v_order.status NOT IN (
    'pending',
    'confirmed',
    'preparing',
    'ready_for_pickup'
  ) THEN
    IF v_order.status = 'out_for_delivery' THEN
      RAISE EXCEPTION 'This delivery is already on the way'
        USING ERRCODE = '22023';
    END IF;
    RAISE EXCEPTION 'This order can no longer be picked up'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET status = 'out_for_delivery'
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'out_for_delivery'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_order_picked_up(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_order_picked_up(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- complete_rider_delivery
-- Rider settlement. Kept idempotent so a retry after a flaky network never
-- creates a duplicate COD row or double-deducts stock.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.complete_rider_delivery(
  p_order_id uuid,
  p_collected_amount numeric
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

  IF p_collected_amount IS NULL OR p_collected_amount < 0 THEN
    RAISE EXCEPTION 'A non-negative collected amount is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You are not assigned to this order'
      USING ERRCODE = '42501';
  END IF;

  IF v_order.status <> 'out_for_delivery' THEN
    RAISE EXCEPTION 'Order is not out for delivery'
      USING ERRCODE = '22023';
  END IF;

  IF p_collected_amount <> v_order.total_payable THEN
    RAISE EXCEPTION 'Collected amount must equal the total payable (৳%)',
      v_order.total_payable
      USING ERRCODE = '22023';
  END IF;

  -- Convert reservations into actual stock deductions.
  UPDATE public.inventory_sources AS s
  SET stock_qty = GREATEST(s.stock_qty - task.qty, 0),
      reserved_qty = GREATEST(s.reserved_qty - task.qty, 0),
      updated_at = now()
  FROM (
    SELECT
      inventory_source_id,
      SUM(quantity)::integer AS qty
    FROM public.fulfillment_tasks
    WHERE order_id = p_order_id
      AND inventory_source_id IS NOT NULL
    GROUP BY inventory_source_id
  ) AS task
  WHERE s.id = task.inventory_source_id;

  UPDATE public.orders
  SET status = 'delivered',
      payment_status = 'collected_by_rider',
      delivered_at = now()
  WHERE id = p_order_id;

  INSERT INTO public.cod_ledger (
    order_id,
    rider_id,
    expected_amount,
    collected_amount,
    deposited_amount,
    status
  )
  VALUES (
    p_order_id,
    v_uid,
    v_order.total_payable,
    p_collected_amount,
    0,
    'pending_deposit'
  )
  ON CONFLICT (order_id) DO UPDATE
  SET
    rider_id = EXCLUDED.rider_id,
    expected_amount = EXCLUDED.expected_amount,
    collected_amount = EXCLUDED.collected_amount,
    status = CASE
      WHEN public.cod_ledger.deposited_amount >= EXCLUDED.collected_amount
        THEN 'reconciled'
      ELSE 'pending_deposit'
    END;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'delivered',
    'payment_status', 'collected_by_rider',
    'collected_amount', p_collected_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_rider_delivery(uuid, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_rider_delivery(uuid, numeric)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- get_available_rider_orders
-- Unclaimed dispatchable orders plus a pickup plan with map coordinates.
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
          ORDER BY (stop.kind = 'hub') DESC, stop.label ASC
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
          MAX(
            CASE
              WHEN grouped.source_type = 'own' THEN z.hub_lat
              ELSE s.lat
            END
          ) AS lat,
          MAX(
            CASE
              WHEN grouped.source_type = 'own' THEN z.hub_lng
              ELSE s.lng
            END
          ) AS lng,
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
        GROUP BY
          grouped.source_type,
          COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup'),
          NULLIF(btrim(s.area), ''),
          NULLIF(btrim(s.phone), '')
      ) AS stop
    ) AS stop_stats ON true
    WHERE o.rider_id IS NULL
      AND o.status IN ('confirmed', 'preparing', 'ready_for_pickup')
  ) AS orders;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_available_rider_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_available_rider_orders() TO authenticated;

-- ----------------------------------------------------------------------------
-- get_rider_my_orders
-- Active deliveries (including ones assigned by admin, even while pending),
-- today's completed deliveries, and the rider's COD exposure.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_rider_my_orders()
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

  SELECT jsonb_build_object(
    'active', COALESCE((
      SELECT jsonb_agg(order_row ORDER BY created_at DESC)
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
            'pickup_stops', COALESCE(stop_stats.stops, '[]'::jsonb),
            'items', COALESCE(item_stats.items, '[]'::jsonb)
          ) AS order_row,
          o.created_at
        FROM public.orders AS o
        LEFT JOIN public.zones AS z ON z.id = o.zone_id
        LEFT JOIN LATERAL (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object('name', oi.product_name_snapshot, 'quantity', oi.quantity)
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
              ORDER BY (stop.kind = 'hub') DESC, stop.label ASC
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
              MAX(
                CASE
                  WHEN grouped.source_type = 'own' THEN z.hub_lat
                  ELSE s.lat
                END
              ) AS lat,
              MAX(
                CASE
                  WHEN grouped.source_type = 'own' THEN z.hub_lng
                  ELSE s.lng
                END
              ) AS lng,
              COALESCE(
                jsonb_agg(
                  jsonb_build_object('name', oi.product_name_snapshot, 'quantity', grouped.quantity)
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
            GROUP BY
              grouped.source_type,
              COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup'),
              NULLIF(btrim(s.area), ''),
              NULLIF(btrim(s.phone), '')
          ) AS stop
        ) AS stop_stats ON true
        WHERE o.rider_id = v_uid
          AND o.status IN (
            'pending',
            'confirmed',
            'preparing',
            'ready_for_pickup',
            'out_for_delivery'
          )
      ) AS orders
    ), '[]'::jsonb),
    'delivered_today', COALESCE((
      SELECT jsonb_agg(order_row ORDER BY delivered_at DESC)
      FROM (
        SELECT
          jsonb_build_object(
            'id', o.id,
            'order_number', o.order_number,
            'status', o.status,
            'created_at', o.created_at,
            'delivered_at', o.delivered_at,
            'total_payable', o.total_payable,
            'customer_name', o.customer_name,
            'zone_name', COALESCE(z.name, 'Zone')
          ) AS order_row,
          o.delivered_at
        FROM public.orders AS o
        LEFT JOIN public.zones AS z ON z.id = o.zone_id
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            date_trunc('day', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka'
          )
      ) AS orders
    ), '[]'::jsonb),
    'cash', jsonb_build_object(
      'pending_total', COALESCE((
        SELECT SUM(GREATEST(collected_amount - deposited_amount, 0))
        FROM public.cod_ledger
        WHERE rider_id = v_uid
          AND status = 'pending_deposit'
      ), 0),
      'pending_count', COALESCE((
        SELECT COUNT(*)::integer
        FROM public.cod_ledger
        WHERE rider_id = v_uid
          AND status = 'pending_deposit'
      ), 0),
      'limit', 5000
    )
  ) INTO v_result;

  RETURN COALESCE(
    v_result,
    jsonb_build_object(
      'active', '[]'::jsonb,
      'delivered_today', '[]'::jsonb,
      'cash', jsonb_build_object('pending_total', 0, 'pending_count', 0, 'limit', 5000)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_rider_my_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_my_orders() TO authenticated;

-- ----------------------------------------------------------------------------
-- claim_order_by_rider
-- Recreated only to add the `ok: true` marker and keep the response shape
-- aligned with the other rider RPCs. Behaviour is unchanged: first rider wins.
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

  PERFORM 1 FROM public.profiles WHERE id = v_uid FOR UPDATE;

  SELECT COUNT(*)::integer
  INTO v_active_count
  FROM public.orders
  WHERE rider_id = v_uid
    AND status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery');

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
    'ok', true,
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
-- get_live_order_tracking
-- Repeated here so this migration alone fixes the customer live map even if an
-- older hosted definition used different parameter names. Drop first because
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
    'rider_heading', o.rider_heading,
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
