-- Migration: 009_repeat_ops.sql
-- Release 1: delivery notes, order status history, and rider earnings.
-- All statements are idempotent.

-- ----------------------------------------------------------------------------
-- 1. Delivery note / landmark supplied at checkout
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_note text;

-- Attach the optional note after the order RPC succeeds. Keeping this separate
-- from place_cod_order avoids changing the stock/COD transaction.
CREATE OR REPLACE FUNCTION public.attach_order_delivery_note(
  p_order_id uuid,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_note text := NULLIF(btrim(p_note), '');
  v_order_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF v_note IS NULL OR char_length(v_note) > 300 THEN
    RAISE EXCEPTION 'Delivery note must be between 1 and 300 characters'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET delivery_note = v_note
  WHERE id = p_order_id
    AND customer_id = v_uid
    AND status NOT IN ('delivered', 'cancelled')
  RETURNING id INTO v_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found or no longer editable'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'delivery_note', v_note
  );
END;
$$;

REVOKE ALL ON FUNCTION public.attach_order_delivery_note(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_order_delivery_note(uuid, text)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Order status history (ops timing + future customer timeline)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_status_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_status_events_order
  ON public.order_status_events (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_status_events_to_status
  ON public.order_status_events (to_status, created_at DESC);

ALTER TABLE public.order_status_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS order_status_events_admin_select
  ON public.order_status_events;
CREATE POLICY order_status_events_admin_select
  ON public.order_status_events
  FOR SELECT TO authenticated
  USING (public.is_admin());

GRANT SELECT ON public.order_status_events TO authenticated;

CREATE OR REPLACE FUNCTION public.record_order_status_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.order_status_events (
      order_id,
      from_status,
      to_status,
      actor_id
    )
    VALUES (
      NEW.id,
      OLD.status,
      NEW.status,
      auth.uid()
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_record_status_event ON public.orders;
CREATE TRIGGER orders_record_status_event
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.record_order_status_event();

-- Seed one event per existing order so early dashboard queries have a point
-- of reference. New transitions are recorded by the trigger above.
INSERT INTO public.order_status_events (
  order_id,
  from_status,
  to_status,
  created_at
)
SELECT
  o.id,
  NULL,
  o.status,
  o.created_at
FROM public.orders AS o
WHERE NOT EXISTS (
  SELECT 1
  FROM public.order_status_events AS e
  WHERE e.order_id = o.id
);

-- ----------------------------------------------------------------------------
-- 3. Rider earnings: delivery pay per completed order + today/week/month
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
            'delivery_note', o.delivery_note,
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
        'week', 0,
        'month', 0,
        'deliveries_today', 0,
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

REVOKE ALL ON FUNCTION public.get_rider_my_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_my_orders() TO authenticated;
