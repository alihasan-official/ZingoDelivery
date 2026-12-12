-- ============================================================================
-- Migration: 014_rider_pickup_tracking.sql
-- Rider upgrade: per-stop pickup completion tracking + yesterday earnings
-- in the rider summaries. Companion push-subscription table is in
-- 015_push_subscriptions.sql (apply right after this file).
-- All statements are idempotent. Run after 013_no_minimum_order.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_row_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Per-stop pickup completions (one row per ticked pickup stop)
--    stop_key: 'hub' for own-stock, 'supplier:<supplier_id>' otherwise.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rider_pickup_completions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  rider_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  stop_key text NOT NULL
    CONSTRAINT rider_pickup_completions_stop_key_check
    CHECK (char_length(stop_key) BETWEEN 1 AND 80),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rider_pickup_completions_order_stop_unique UNIQUE (order_id, stop_key)
);

CREATE INDEX IF NOT EXISTS idx_rider_pickup_completions_rider
  ON public.rider_pickup_completions (rider_id, created_at DESC);

ALTER TABLE public.rider_pickup_completions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rider_pickup_completions_select ON public.rider_pickup_completions;
CREATE POLICY rider_pickup_completions_select ON public.rider_pickup_completions
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS rider_pickup_completions_insert ON public.rider_pickup_completions;
CREATE POLICY rider_pickup_completions_insert ON public.rider_pickup_completions
  FOR INSERT TO authenticated
  WITH CHECK (rider_id = auth.uid());

DROP POLICY IF EXISTS rider_pickup_completions_update ON public.rider_pickup_completions;
CREATE POLICY rider_pickup_completions_update ON public.rider_pickup_completions
  FOR UPDATE TO authenticated
  USING (rider_id = auth.uid())
  WITH CHECK (rider_id = auth.uid());

DROP POLICY IF EXISTS rider_pickup_completions_delete ON public.rider_pickup_completions;
CREATE POLICY rider_pickup_completions_delete ON public.rider_pickup_completions
  FOR DELETE TO authenticated
  USING (rider_id = auth.uid());

REVOKE ALL ON public.rider_pickup_completions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rider_pickup_completions TO authenticated;

DROP TRIGGER IF EXISTS rider_pickup_completions_set_updated_at
  ON public.rider_pickup_completions;
CREATE TRIGGER rider_pickup_completions_set_updated_at
  BEFORE UPDATE ON public.rider_pickup_completions
  FOR EACH ROW EXECUTE FUNCTION public.set_row_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Tick / untick one pickup stop (assigned rider, before pickup only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_pickup_stop_completed(
  p_order_id uuid,
  p_stop_key text,
  p_completed boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_valid boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = v_uid AND role = 'rider' AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND rider_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This delivery is no longer assigned to you' USING ERRCODE = '42501';
  END IF;

  IF v_order.status NOT IN ('confirmed', 'preparing', 'ready_for_pickup') THEN
    RAISE EXCEPTION 'Pickup stops can only be ticked before pickup' USING ERRCODE = '22023';
  END IF;

  IF p_stop_key IS NULL OR btrim(p_stop_key) = '' THEN
    RAISE EXCEPTION 'Invalid pickup stop' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.fulfillment_tasks AS t
    WHERE t.order_id = p_order_id
      AND (
        (t.source_type = 'own' AND p_stop_key = 'hub')
        OR (t.source_type = 'supplier' AND p_stop_key = 'supplier:' || t.supplier_id::text)
      )
  ) INTO v_valid;

  IF NOT COALESCE(v_valid, false) THEN
    RAISE EXCEPTION 'Pickup stop not found for this order' USING ERRCODE = '22023';
  END IF;

  IF p_completed THEN
    INSERT INTO public.rider_pickup_completions (order_id, rider_id, stop_key, completed_at)
    VALUES (p_order_id, v_uid, p_stop_key, now())
    ON CONFLICT (order_id, stop_key)
    DO UPDATE SET rider_id = EXCLUDED.rider_id, completed_at = now();
  ELSE
    DELETE FROM public.rider_pickup_completions
    WHERE order_id = p_order_id AND stop_key = p_stop_key AND rider_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'stop_key', p_stop_key,
    'completed', p_completed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_pickup_stop_completed(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_pickup_stop_completed(uuid, text, boolean) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. get_rider_my_orders with stop_key/completed_at per stop + yesterday totals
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
              ORDER BY stop.kind DESC, stop.label ASC
            ),
            '[]'::jsonb
          ) AS stops
          FROM (
            SELECT
              CASE WHEN grouped.source_type = 'own' THEN 'hub' ELSE 'supplier' END AS kind,
              CASE
                WHEN grouped.source_type = 'own' THEN 'hub'
                ELSE 'supplier:' || grouped.supplier_id::text
              END AS stop_key,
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
              GROUP BY t.source_type, t.supplier_id, t.order_item_id
            ) AS grouped
            JOIN public.order_items AS oi ON oi.id = grouped.order_item_id
            LEFT JOIN public.suppliers AS s ON s.id = grouped.supplier_id
            LEFT JOIN public.zones AS z2 ON z2.id = o.zone_id
            LEFT JOIN public.rider_pickup_completions AS c
              ON c.order_id = o.id
             AND c.stop_key = CASE
                   WHEN grouped.source_type = 'own' THEN 'hub'
                   ELSE 'supplier:' || grouped.supplier_id::text
                 END
            GROUP BY
              grouped.source_type,
              grouped.supplier_id,
              COALESCE(NULLIF(btrim(s.name), ''), 'Supplier pickup'),
              NULLIF(btrim(s.area), ''),
              NULLIF(btrim(s.phone), ''),
              z2.hub_lat,
              z2.hub_lng,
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

REVOKE ALL ON FUNCTION public.get_rider_my_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_my_orders() TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Earnings summary with a 'yesterday' period (today-vs-yesterday delta)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_rider_earnings_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today_start timestamptz :=
    date_trunc('day', now() AT TIME ZONE 'Asia/Dhaka') AT TIME ZONE 'Asia/Dhaka';
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = v_uid AND role = 'rider' AND is_active
  ) THEN
    RAISE EXCEPTION 'An active rider profile is required' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'today', jsonb_build_object(
      'count', COALESCE(SUM(CASE WHEN d.delivered_at >= v_today_start THEN 1 ELSE 0 END), 0),
      'earnings', COALESCE(SUM(CASE WHEN d.delivered_at >= v_today_start THEN d.rider_cost ELSE 0 END), 0)
    ),,
    'yesterday', jsonb_build_object(
      'count', COALESCE(SUM(CASE WHEN d.delivered_at >= v_today_start - interval '1 day' AND d.delivered_at < v_today_start THEN 1 ELSE 0 END), 0),
      'earnings', COALESCE(SUM(CASE WHEN d.delivered_at >= v_today_start - interval '1 day' AND d.delivered_at < v_today_start THEN d.rider_cost ELSE 0 END), 0)
    ),
    'last7', jsonb_build_object(
      'count', COALESCE(SUM(CASE WHEN d.delivered_at >= v_today_start - interval '6 days' THEN 1 ELSE 0 END), 0),
      'earnings', COALESCE(SUM(CASE WHEN d.delivered_at >= v_today_start - interval '6 days' THEN d.rider_cost ELSE 0 END), 0)
    ),
    'last30', jsonb_build_object(
      'count', COALESCE(SUM(CASE WHEN d.delivered_at >= v_today_start - interval '29 days' THEN 1 ELSE 0 END), 0),
      'earnings', COALESCE(SUM(CASE WHEN d.delivered_at >= v_today_start - interval '29 days' THEN d.rider_cost ELSE 0 END), 0)
    ),
    'pending_cash', COALESCE((
      SELECT SUM(GREATEST(l.collected_amount - l.deposited_amount, 0))
      FROM public.cod_ledger AS l
      WHERE l.rider_id = v_uid AND l.status <> 'reconciled'
    ), 0),
    'deposited_total', COALESCE((
      SELECT SUM(l.deposited_amount)
      FROM public.cod_ledger AS l
      WHERE l.rider_id = v_uid
    ), 0),
    'recent', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.delivered_at DESC)
      FROM (
        SELECT
          o.order_number,
          o.rider_cost AS earnings,
          o.total_payable AS collected,
          o.delivered_at
        FROM public.orders AS o
        WHERE o.rider_id = v_uid
          AND o.status = 'delivered'
          AND o.delivered_at IS NOT NULL
        ORDER BY o.delivered_at DESC
        LIMIT 20
      ) AS r
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM public.orders AS d
  WHERE d.rider_id = v_uid
    AND d.status = 'delivered'
    AND d.delivered_at IS NOT NULL;

  RETURN COALESCE(v_result, jsonb_build_object(
    'today', jsonb_build_object('count', 0, 'earnings', 0),
    'yesterday', jsonb_build_object('count', 0, 'earnings', 0),
    'last7', jsonb_build_object('count', 0, 'earnings', 0),
    'last30', jsonb_build_object('count', 0, 'earnings', 0),
    'pending_cash', 0,
    'deposited_total', 0,
    'recent', '[]'::jsonb
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.get_rider_earnings_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_earnings_summary() TO authenticated;
