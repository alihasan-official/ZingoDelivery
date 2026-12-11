-- ============================================================================
-- ZingoDelivery v3.0 — Rider multi-stop route coordinates
-- Migration: 007_rider_route_coordinates.sql
--
-- Adds:
--   * suppliers.lat / suppliers.lng (optional map pin)
--   * hub + pickup-stop coordinates in the rider dispatch RPCs
--
-- The customer live-tracking RPC is untouched: customers still only see the
-- rider and their own drop-off, never supplier names or locations.
--
-- Idempotent. Run after 006_live_tracking.sql.
-- If your hosted database already applied the reverted rider migration 007,
-- save this file as 008_rider_route_coordinates.sql instead.
-- ============================================================================

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'suppliers_lat_lng_range'
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_lat_lng_range CHECK (
        (lat IS NULL AND lng IS NULL)
        OR (
          lat BETWEEN -90 AND 90
          AND lng BETWEEN -180 AND 180
        )
      );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- get_available_rider_orders
-- Now returns hub_lat/hub_lng and lat/lng on every pickup stop so the rider map
-- can draw the full rider -> pickup stops -> customer route.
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
      AND o.status IN ('confirmed', 'preparing', 'ready_for_pickup')
  ) AS orders;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_available_rider_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_available_rider_orders() TO authenticated;

-- ----------------------------------------------------------------------------
-- get_rider_my_orders
-- Same coordinate additions for the rider's active orders.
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
