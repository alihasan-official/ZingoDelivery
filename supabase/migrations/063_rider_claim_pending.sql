-- Migration 063: rider-first order flow
-- Allow riders to see and claim pending orders (admin not required for confirmation).
-- When a rider claims a pending/confirmed order, it is assigned and moved to
-- ready_for_pickup so the rider can proceed straight to pickup.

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
          'supplier' AS kind,
          COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup') AS label,
          NULLIF(btrim(s.area), '') AS area,
          NULLIF(btrim(s.phone), '') AS phone,
          s.lat AS lat,
          s.lng AS lng,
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
          s.lat,
          s.lng
      ) AS stop
    ) AS stop_stats ON true
    WHERE o.rider_id IS NULL
      AND o.trip_id IS NULL
      AND o.status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup')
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

  IF v_order.status NOT IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup') THEN
    RAISE EXCEPTION 'This order is no longer available to claim.'
      USING ERRCODE = '22023';
  END IF;

  IF (v_outstanding + v_order.total_payable) > 5000 THEN
    RAISE EXCEPTION 'Claiming this order would exceed the ৳5,000 cash limit. Deposit cash first.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET rider_id = v_uid,
      status = CASE WHEN status IN ('pending', 'confirmed') THEN 'ready_for_pickup' ELSE status END
  WHERE id = p_order_id
    AND rider_id IS NULL
    AND status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup')
  RETURNING id INTO v_updated_id;

  IF v_updated_id IS NULL THEN
    RAISE EXCEPTION 'This order was already claimed by another rider.'
      USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', CASE WHEN v_order.status IN ('pending', 'confirmed') THEN 'ready_for_pickup' ELSE v_order.status END,
    'claimed_by', v_uid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_order_by_rider(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_order_by_rider(uuid) TO authenticated;

