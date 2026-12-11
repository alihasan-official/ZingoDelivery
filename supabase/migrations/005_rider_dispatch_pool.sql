-- ============================================================================
-- ZingoDelivery v3.0 — Step 8 rider auto-dispatch pool
-- Migration: 005_rider_dispatch_pool.sql
--
-- Adds a Pathao-style rider pool:
--   * get_available_rider_orders() — unclaimed dispatchable orders + pickup plan
--   * get_rider_my_orders()        — rider's active/delivered orders + cash summary
--   * claim_order_by_rider(order_id) — atomic first-rider-wins claim with limits
--
-- Privacy: returned pickup stops expose supplier name/area/phone for rider
-- navigation only. Purchase costs, margins, and sourcing totals are never
-- returned.
-- ============================================================================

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
          AND o.status IN ('confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery')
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

  RETURN COALESCE(v_result, jsonb_build_object('active','[]'::jsonb,'delivered_today','[]'::jsonb,'cash',jsonb_build_object('pending_total',0,'pending_count',0,'limit',5000)));
END;
$$;

REVOKE ALL ON FUNCTION public.get_rider_my_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_my_orders() TO authenticated;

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
