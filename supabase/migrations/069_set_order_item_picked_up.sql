-- Migration 069: item-level pickup tracking for rider orders.
--
-- Extends the get_rider_my_orders payload so each order item includes its id,
-- item_status and purchased_at. This lets the rider mobile UI list the order
-- items (not supplier store cards) as the pickup checklist and tick each item
-- as collected via set_order_item_picked_up().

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
            'delivery_note', o.delivery_note,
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
              jsonb_build_object('id', oi.id, 'name', oi.product_name_snapshot, 'quantity', oi.quantity, 'item_status', oi.item_status, 'purchased_at', oi.purchased_at)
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
                'stop_key', stop.stop_key,
                'label', stop.label,
                'completed_at', stop.completed_at,
                'completed', stop.completed_at IS NOT NULL,
                'area', stop.area,
                'phone', stop.phone,
                'lat', stop.lat,
                'lng', stop.lng,
                'items', stop.items
              )
              ORDER BY stop.label ASC
            ),
            '[]'::jsonb
          ) AS stops
          FROM (
            SELECT
              'supplier' AS kind,
              'supplier:' || grouped.supplier_id::text AS stop_key,
              COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup') AS label,
              NULLIF(btrim(s.area), '') AS area,
              NULLIF(btrim(s.phone), '') AS phone,
              s.lat AS lat,
              s.lng AS lng,
              c.completed_at AS completed_at,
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
                AND t.source_type = 'supplier'
              GROUP BY t.source_type, t.supplier_id, t.order_item_id
            ) AS grouped
            JOIN public.order_items AS oi ON oi.id = grouped.order_item_id
            LEFT JOIN public.suppliers AS s ON s.id = grouped.supplier_id
            LEFT JOIN public.rider_pickup_completions AS c
              ON c.order_id = o.id
             AND c.stop_key = 'supplier:' || grouped.supplier_id::text
            GROUP BY
              grouped.supplier_id,
              COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup'),
              NULLIF(btrim(s.area), ''),
              NULLIF(btrim(s.phone), ''),
              s.lat,
              s.lng,
              c.completed_at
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
            'rider_cost', o.rider_cost,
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
    'earnings', jsonb_build_object(
      'today', COALESCE((
        SELECT SUM(o.rider_cost)
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            date_trunc('day', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka'
          )
      ), 0),
      'yesterday', COALESCE((
        SELECT SUM(o.rider_cost)
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            (date_trunc('day', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka') - interval '1 day'
          )
          AND o.delivered_at < (date_trunc('day', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka')
      ), 0),
      'week', COALESCE((
        SELECT SUM(o.rider_cost)
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            date_trunc('week', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka'
          )
      ), 0),
      'month', COALESCE((
        SELECT SUM(o.rider_cost)
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            date_trunc('month', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka'
          )
      ), 0),
      'deliveries_today', COALESCE((
        SELECT COUNT(*)::integer
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            date_trunc('day', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka'
          )
      ), 0),
      'deliveries_yesterday', COALESCE((
        SELECT COUNT(*)::integer
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            (date_trunc('day', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka') - interval '1 day'
          )
          AND o.delivered_at < (date_trunc('day', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka')
      ), 0),
      'deliveries_week', COALESCE((
        SELECT COUNT(*)::integer
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            date_trunc('week', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka'
          )
      ), 0),
      'deliveries_month', COALESCE((
        SELECT COUNT(*)::integer
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at >= (
            date_trunc('month', timezone('Asia/Dhaka', now()))
            AT TIME ZONE 'Asia/Dhaka'
          )
      ), 0)
    ),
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
      'earnings', jsonb_build_object(
        'today', 0,
        'yesterday', 0,
        'week', 0,
        'month', 0,
        'deliveries_today', 0,
        'deliveries_yesterday', 0,
        'deliveries_week', 0,
        'deliveries_month', 0
      ),
      'cash', jsonb_build_object(
        'pending_total', 0,
        'pending_count', 0,
        'limit', 5000
      )
    )
  );
END;
$$;
-- ----------------------------------------------------------------------------
-- set_order_item_picked_up: mark an order item as purchased (rider-only).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_order_item_picked_up(
  p_order_id uuid,
  p_item_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_item public.order_items%ROWTYPE;
  v_valid boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL OR p_item_id IS NULL THEN
    RAISE EXCEPTION 'Order id and item id are required' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'rider' AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND rider_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This delivery is not assigned to you' USING ERRCODE = '42501';
  END IF;

  IF v_order.status NOT IN ('confirmed', 'preparing', 'ready_for_pickup') THEN
    RAISE EXCEPTION 'Pickup items can only be ticked before pickup'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_item
  FROM public.order_items
  WHERE id = p_item_id AND order_id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order item not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_item.item_status <> 'pending' THEN
    RETURN jsonb_build_object(
      'order_id', p_order_id,
      'item_id', p_item_id,
      'completed', true
    );
  END IF;

  UPDATE public.order_items
  SET item_status = 'purchased',
      purchased_at = now()
  WHERE id = p_item_id
  RETURNING id INTO v_item.id;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'item_id', p_item_id,
    'completed', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_order_item_picked_up(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_order_item_picked_up(uuid, uuid)
  TO authenticated;

