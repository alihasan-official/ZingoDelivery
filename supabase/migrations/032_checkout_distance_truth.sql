-- ============================================================================
-- 032: Checkout distance truth (Wave 4)
--
-- place_cod_order no longer trusts a caller-supplied distance blindly:
-- with a delivery pin present it recomputes the straight-line hub->pin
-- distance in SQL and accepts the claimed road distance only inside a
-- sane band (straight .. max(3x straight, straight+5km)); outside the
-- band it falls back to straight-line x 1.35 and marks the method
-- 'haversine'. Everything else is byte-identical to migration 013.
--
-- Idempotent; safe to re-run. Apply after 031.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.place_cod_order(
  p_customer_name text,
  p_customer_phone text,
  p_zone_id uuid,
  p_delivery_address text,
  p_items jsonb,
  p_delivery_lat double precision DEFAULT NULL,
  p_delivery_lng double precision DEFAULT NULL,
  p_distance_km numeric DEFAULT 0,
  p_distance_method text DEFAULT 'osrm'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_zone public.zones%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_source public.inventory_sources%ROWTYPE;
  v_item record;
  v_invalid boolean := false;
  v_items jsonb;
  v_remaining integer;
  v_take integer;
  v_subtotal numeric(10, 2) := 0;
  v_base_fee numeric(10, 2) := 0;
  v_surcharge numeric(10, 2) := 0;
  v_total numeric(10, 2) := 0;
  v_distance numeric(6, 2) := 0;
  v_straight_km numeric(6, 2) := 0;
  v_distance_method text;
  v_free_delivery boolean := false;
  v_order_id uuid;
  v_order_item_id uuid;
  v_order_number text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT v_profile.is_active THEN
    RAISE EXCEPTION 'An active customer profile is required'
      USING ERRCODE = '42501';
  END IF;

  IF NULLIF(btrim(p_customer_name), '') IS NULL THEN
    RAISE EXCEPTION 'Customer name is required' USING ERRCODE = '22023';
  END IF;

  IF NULLIF(btrim(p_customer_phone), '') IS NULL THEN
    RAISE EXCEPTION 'Customer phone is required' USING ERRCODE = '22023';
  END IF;

  IF NULLIF(btrim(p_delivery_address), '') IS NULL THEN
    RAISE EXCEPTION 'Delivery address is required' USING ERRCODE = '22023';
  END IF;

  IF p_items IS NULL
     OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one order item is required'
      USING ERRCODE = '22023';
  END IF;

  -- Strict shape validation before any cast is attempted.
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS item
    WHERE jsonb_typeof(item) <> 'object'
       OR item ->> 'product_id' IS NULL
       OR item ->> 'product_id' !~*
          '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR COALESCE(item ->> 'quantity', '') !~ '^[1-9][0-9]{0,3}$'
  ) INTO v_invalid;

  IF v_invalid THEN
    RAISE EXCEPTION 'Each item needs a valid product_id and a quantity from 1 to 9999'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT SUM((item ->> 'quantity')::integer) AS qty
      FROM jsonb_array_elements(p_items) AS item
      GROUP BY (item ->> 'product_id')::uuid
    ) AS grouped
    WHERE grouped.qty > 9999
  ) THEN
    RAISE EXCEPTION 'Quantity per product cannot exceed 9999'
      USING ERRCODE = '22023';
  END IF;

  -- Collapse duplicate lines into one aggregate line per product.
  SELECT jsonb_agg(
           jsonb_build_object(
             'product_id', grouped.product_id,
             'quantity', grouped.total_qty
           )
           ORDER BY grouped.product_id
         )
  INTO v_items
  FROM (
    SELECT
      (item ->> 'product_id')::uuid AS product_id,
      SUM((item ->> 'quantity')::integer)::integer AS total_qty
    FROM jsonb_array_elements(p_items) AS item
    GROUP BY (item ->> 'product_id')::uuid
  ) AS grouped;

  IF v_items IS NULL OR jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'At least one order item is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_zone
  FROM public.zones
  WHERE id = p_zone_id;

  IF NOT FOUND OR NOT v_zone.is_open THEN
    RAISE EXCEPTION 'This delivery zone is currently closed'
      USING ERRCODE = '22023';
  END IF;

  IF p_delivery_lat IS NOT NULL
     AND (p_delivery_lat < -90 OR p_delivery_lat > 90) THEN
    RAISE EXCEPTION 'Invalid delivery latitude' USING ERRCODE = '22023';
  END IF;

  IF p_delivery_lng IS NOT NULL
     AND (p_delivery_lng < -180 OR p_delivery_lng > 180) THEN
    RAISE EXCEPTION 'Invalid delivery longitude' USING ERRCODE = '22023';
  END IF;

  IF p_delivery_lat IS NULL OR p_delivery_lng IS NULL THEN
    RAISE EXCEPTION 'A delivery pin is required to place an order. Tap the map to set a location.'
      USING ERRCODE = '22023';
  END IF;

  v_distance_method := CASE
    WHEN lower(COALESCE(p_distance_method, 'osrm')) IN ('osrm', 'haversine')
      THEN lower(p_distance_method)
    ELSE 'osrm'
  END;

  v_distance := GREATEST(COALESCE(p_distance_km, 0), 0);

  -- Server-authoritative distance (wave 4): the supplied distance is only
  -- a claim. When a pin is present, compute the straight-line hub -> pin
  -- distance here and accept the claim only inside a sane road band;
  -- otherwise fall back to straight-line x 1.35 (the app-wide OSRM
  -- fallback factor) and mark the method haversine. This stops a direct
  -- RPC caller under-charging delivery by passing a fake distance.
  IF p_delivery_lat IS NOT NULL AND p_delivery_lng IS NOT NULL THEN
    v_straight_km := round(
      public.haversine_km(
        v_zone.hub_lat,
        v_zone.hub_lng,
        p_delivery_lat,
        p_delivery_lng
      )::numeric,
      2
    );

    IF v_distance >= v_straight_km
       AND v_distance <= GREATEST(v_straight_km * 3, v_straight_km + 5) THEN
      -- Claimed road distance is plausible; keep it and its method.
      NULL;
    ELSE
      v_distance := round(v_straight_km * 1.35, 2);
      v_distance_method := 'haversine';
    END IF;
    -- Chittagong service-area bound: reject pins implausibly far from hub.
    IF v_straight_km > 90 THEN
      RAISE EXCEPTION 'Delivery address is outside the service area. Please select a Chittagong location.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_distance := LEAST(round(v_distance, 2), 9999.99);

  -- Validate products against live DB prices, then compute the subtotal.
  -- FOR SHARE pins prices/status until this transaction finishes.
  FOR v_item IN
    SELECT
      (element ->> 'product_id')::uuid AS product_id,
      (element ->> 'quantity')::integer AS quantity
    FROM jsonb_array_elements(v_items) AS element
    ORDER BY (element ->> 'product_id')::uuid
  LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
    FOR SHARE;

    IF NOT FOUND OR v_product.status <> 'published' THEN
      RAISE EXCEPTION 'Product % is not available',
        COALESCE(v_product.name, v_item.product_id::text)
        USING ERRCODE = '22023';
    END IF;

    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity for product %', v_product.name
        USING ERRCODE = '22023';
    END IF;

    v_subtotal := v_subtotal + (v_product.selling_price * v_item.quantity);
  END LOOP;

  v_subtotal := round(v_subtotal, 2);

  IF v_subtotal <= 0 THEN
    RAISE EXCEPTION 'Order amount must be more than ৳0'
      USING ERRCODE = '22023';
  END IF;

  IF v_zone.free_delivery_min IS NOT NULL
     AND v_subtotal >= v_zone.free_delivery_min THEN
    v_free_delivery := true;
  ELSE
    v_base_fee := round(v_zone.base_fee, 2);
    v_surcharge := round(v_distance * v_zone.per_km_rate, 2);
  END IF;

  v_total := round(v_subtotal + v_base_fee + v_surcharge, 2);

  v_order_number := 'ZG' || nextval('public.order_number_seq')::text;

  INSERT INTO public.orders (
    order_number,
    customer_id,
    customer_name,
    customer_phone,
    zone_id,
    delivery_address,
    delivery_lat,
    delivery_lng,
    distance_km,
    distance_method,
    subtotal,
    zone_base_fee,
    distance_surcharge,
    total_payable,
    status,
    payment_status
  )
  VALUES (
    v_order_number,
    v_uid,
    btrim(p_customer_name),
    btrim(p_customer_phone),
    v_zone.id,
    btrim(p_delivery_address),
    p_delivery_lat,
    p_delivery_lng,
    v_distance,
    v_distance_method,
    v_subtotal,
    v_base_fee,
    v_surcharge,
    v_total,
    'pending',
    'unpaid'
  )
  RETURNING id INTO v_order_id;

  -- Reserve stock own-first, then supplier stock from lowest purchase cost.
  -- Sources are locked in a deterministic order to avoid deadlocks.
  FOR v_item IN
    SELECT
      (element ->> 'product_id')::uuid AS product_id,
      (element ->> 'quantity')::integer AS quantity
    FROM jsonb_array_elements(v_items) AS element
    ORDER BY (element ->> 'product_id')::uuid
  LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_item.product_id;

    INSERT INTO public.order_items (
      order_id,
      product_id,
      product_name_snapshot,
      quantity,
      unit_price
    )
    VALUES (
      v_order_id,
      v_product.id,
      v_product.name,
      v_item.quantity,
      v_product.selling_price
    )
    RETURNING id INTO v_order_item_id;

    v_remaining := v_item.quantity;

    FOR v_source IN
      SELECT *
      FROM public.inventory_sources
      WHERE product_id = v_item.product_id
      ORDER BY (source_type = 'own') DESC, purchase_cost ASC, id ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;

      v_take := LEAST(
        v_remaining,
        GREATEST(v_source.stock_qty - v_source.reserved_qty, 0)
      );

      IF v_take <= 0 THEN
        CONTINUE;
      END IF;

      UPDATE public.inventory_sources
      SET reserved_qty = reserved_qty + v_take,
          updated_at = now()
      WHERE id = v_source.id;

      INSERT INTO public.fulfillment_tasks (
        order_id,
        order_item_id,
        inventory_source_id,
        product_id,
        source_type,
        supplier_id,
        quantity,
        unit_purchase_cost,
        status
      )
      VALUES (
        v_order_id,
        v_order_item_id,
        v_source.id,
        v_item.product_id,
        v_source.source_type,
        v_source.supplier_id,
        v_take,
        v_source.purchase_cost,
        'pending'
      );

      v_remaining := v_remaining - v_take;
    END LOOP;

    IF v_remaining > 0 THEN
      RAISE EXCEPTION 'Insufficient stock for %', v_product.name
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'zone_base_fee', v_base_fee,
    'distance_surcharge', v_surcharge,
    'total_payable', v_total,
    'distance_km', v_distance,
    'distance_method', v_distance_method,
    'free_delivery_applied', v_free_delivery,
    'status', 'pending',
    'payment_status', 'unpaid'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_cod_order(text, text, uuid, text, jsonb, double precision, double precision, numeric, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_cod_order(text, text, uuid, text, jsonb, double precision, double precision, numeric, text)
  TO authenticated;
