-- ============================================================================
-- ZingoDelivery v3.0 — Hybrid Inventory & Delivery Platform
-- Migration: 001_zingo_schema.sql
--
-- Target: Supabase Postgres (requires the `auth` schema/functions).
-- This file is IDEMPOTENT: safe to re-run on an existing database.
--
-- Security model:
--   * RLS enabled on every public table.
--   * Only admins can read suppliers, costs, and fulfillment sourcing data.
--   * Customers/riders can never read supplier or purchase-cost columns.
--   * Stock reservation / release and COD settlement happen only through
--     SECURITY DEFINER RPCs, never through direct table writes.
-- ============================================================================

-- ============================================================================
-- 0. SEQUENCE
-- ============================================================================
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq
  START WITH 1001
  INCREMENT BY 1;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name text,
  phone text,
  role text NOT NULL DEFAULT 'customer'
    CONSTRAINT profiles_role_check CHECK (role IN ('customer', 'admin', 'rider')),
  default_address text,
  default_zone_id uuid,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  areas_description text,
  is_open boolean NOT NULL DEFAULT true,
  base_fee numeric(10, 2) NOT NULL DEFAULT 30,
  per_km_rate numeric(10, 2) NOT NULL DEFAULT 5,
  min_order_amount numeric(10, 2) NOT NULL DEFAULT 100,
  free_delivery_min numeric(10, 2),
  hub_lat double precision NOT NULL DEFAULT 22.3591,
  hub_lng double precision NOT NULL DEFAULT 91.8215,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  area text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text UNIQUE,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  category_id uuid REFERENCES public.categories (id),
  image_url text,
  unit_label text NOT NULL DEFAULT '1 pc',
  selling_price numeric(10, 2) NOT NULL
    CONSTRAINT products_selling_price_check CHECK (selling_price >= 0),
  status text NOT NULL DEFAULT 'draft'
    CONSTRAINT products_status_check CHECK (
      status IN ('draft', 'published', 'out_of_stock', 'unavailable', 'discontinued')
    ),
  low_stock_threshold integer NOT NULL DEFAULT 5,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE CASCADE,
  source_type text NOT NULL
    CONSTRAINT inventory_sources_source_type_check CHECK (source_type IN ('own', 'supplier')),
  supplier_id uuid REFERENCES public.suppliers (id) ON DELETE SET NULL,
  purchase_cost numeric(10, 2) NOT NULL
    CONSTRAINT inventory_sources_purchase_cost_check CHECK (purchase_cost >= 0),
  stock_qty integer NOT NULL DEFAULT 0
    CONSTRAINT inventory_sources_stock_qty_check CHECK (stock_qty >= 0),
  reserved_qty integer NOT NULL DEFAULT 0
    CONSTRAINT inventory_sources_reserved_qty_check CHECK (reserved_qty >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  customer_id uuid REFERENCES public.profiles (id),
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  zone_id uuid REFERENCES public.zones (id),
  delivery_address text NOT NULL,
  delivery_lat double precision,
  delivery_lng double precision,
  distance_km numeric(6, 2) NOT NULL DEFAULT 0,
  distance_method text NOT NULL DEFAULT 'osrm',
  subtotal numeric(10, 2) NOT NULL,
  zone_base_fee numeric(10, 2) NOT NULL,
  distance_surcharge numeric(10, 2) NOT NULL,
  total_payable numeric(10, 2) NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT orders_status_check CHECK (
      status IN (
        'pending', 'confirmed', 'preparing', 'ready_for_pickup',
        'out_for_delivery', 'delivered', 'cancelled'
      )
    ),
  payment_status text NOT NULL DEFAULT 'unpaid'
    CONSTRAINT orders_payment_status_check CHECK (
      payment_status IN ('unpaid', 'collected_by_rider', 'deposited')
    ),
  rider_id uuid REFERENCES public.profiles (id),
  rider_cost numeric(10, 2) NOT NULL DEFAULT 25,
  packaging_cost numeric(10, 2) NOT NULL DEFAULT 10,
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products (id),
  product_name_snapshot text NOT NULL,
  quantity integer NOT NULL
    CONSTRAINT order_items_quantity_check CHECK (quantity > 0),
  unit_price numeric(10, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.fulfillment_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL REFERENCES public.order_items (id) ON DELETE CASCADE,
  inventory_source_id uuid REFERENCES public.inventory_sources (id),
  product_id uuid REFERENCES public.products (id),
  source_type text NOT NULL
    CONSTRAINT fulfillment_tasks_source_type_check CHECK (source_type IN ('own', 'supplier')),
  supplier_id uuid REFERENCES public.suppliers (id),
  quantity integer NOT NULL
    CONSTRAINT fulfillment_tasks_quantity_check CHECK (quantity > 0),
  unit_purchase_cost numeric(10, 2) NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT fulfillment_tasks_status_check CHECK (
      status IN ('pending', 'sourced', 'at_hub', 'packed')
    ),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cod_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders (id) ON DELETE CASCADE,
  rider_id uuid REFERENCES public.profiles (id),
  expected_amount numeric(10, 2) NOT NULL,
  collected_amount numeric(10, 2) NOT NULL,
  deposited_amount numeric(10, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending_deposit'
    CONSTRAINT cod_ledger_status_check CHECK (
      status IN ('pending_deposit', 'reconciled')
    ),
  reconciled_by uuid REFERENCES public.profiles (id),
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.returns_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.profiles (id),
  type text NOT NULL
    CONSTRAINT returns_refunds_type_check CHECK (type IN ('cancellation', 'return')),
  reason text NOT NULL,
  proof_image_url text,
  status text NOT NULL DEFAULT 'requested'
    CONSTRAINT returns_refunds_status_check CHECK (
      status IN ('requested', 'approved', 'rejected', 'refunded')
    ),
  refund_amount numeric(10, 2) NOT NULL DEFAULT 0,
  admin_decision_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. HELPER FUNCTIONS & TRIGGERS
-- ============================================================================

-- Admin check used by RLS policies. SECURITY DEFINER avoids RLS recursion.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND is_active
  );
$$;

-- Straight-line distance in kilometres. Used only as a safety floor for the
-- distance supplied by the server-side OSRM calculation.
CREATE OR REPLACE FUNCTION public.haversine_km(
  p_lat1 double precision,
  p_lng1 double precision,
  p_lat2 double precision,
  p_lng2 double precision
)
RETURNS double precision
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT 6371.0 * 2 * asin(
    least(
      1.0,
      sqrt(
        power(sin(radians(p_lat2 - p_lat1) / 2.0), 2)
        + cos(radians(p_lat1)) * cos(radians(p_lat2))
          * power(sin(radians(p_lng2 - p_lng1) / 2.0), 2)
      )
    )
  );
$$;

-- Keep updated_at accurate on direct admin edits.
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Create a customer profile whenever a Supabase auth user is created.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
    COALESCE(NEW.raw_user_meta_data ->> 'phone', NEW.phone),
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Block non-admins from escalating their own role.
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- Trusted server-side/service-role writes (and SQL console) may set roles.
    IF auth.uid() IS NULL OR COALESCE(auth.role(), '') = 'service_role' THEN
      RETURN NEW;
    END IF;

    IF NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only admins can change profile roles'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS profiles_protect_role ON public.profiles;
CREATE TRIGGER profiles_protect_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role();

DROP TRIGGER IF EXISTS inventory_sources_touch_updated_at ON public.inventory_sources;
CREATE TRIGGER inventory_sources_touch_updated_at
  BEFORE UPDATE ON public.inventory_sources
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS fulfillment_tasks_touch_updated_at ON public.fulfillment_tasks;
CREATE TRIGGER fulfillment_tasks_touch_updated_at
  BEFORE UPDATE ON public.fulfillment_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- 3. PUBLIC PRODUCT VIEW
--    Aggregated stock only. No supplier, source, or purchase-cost columns.
-- ============================================================================

CREATE OR REPLACE VIEW public.public_products_view AS
SELECT
  p.id,
  p.sku,
  p.name,
  p.slug,
  p.description,
  p.category_id,
  c.name AS category_name,
  c.slug AS category_slug,
  p.image_url,
  p.unit_label,
  p.selling_price,
  p.status,
  p.low_stock_threshold,
  p.created_at,
  GREATEST(
    COALESCE(SUM(s.stock_qty - s.reserved_qty), 0),
    0
  )::integer AS available_stock
FROM public.products AS p
LEFT JOIN public.categories AS c
  ON c.id = p.category_id
LEFT JOIN public.inventory_sources AS s
  ON s.product_id = p.id
WHERE p.status = 'published'
GROUP BY
  p.id,
  p.sku,
  p.name,
  p.slug,
  p.description,
  p.category_id,
  c.name,
  c.slug,
  p.image_url,
  p.unit_label,
  p.selling_price,
  p.status,
  p.low_stock_threshold,
  p.created_at;

-- ============================================================================
-- 4. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);
CREATE INDEX IF NOT EXISTS idx_profiles_zone ON public.profiles (default_zone_id);

CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_status ON public.products (status);

CREATE INDEX IF NOT EXISTS idx_inventory_sources_product ON public.inventory_sources (product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_sources_supplier ON public.inventory_sources (supplier_id);

CREATE INDEX IF NOT EXISTS idx_orders_customer ON public.orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_rider ON public.orders (rider_id);
CREATE INDEX IF NOT EXISTS idx_orders_zone ON public.orders (zone_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON public.order_items (product_id);

CREATE INDEX IF NOT EXISTS idx_fulfillment_tasks_order ON public.fulfillment_tasks (order_id);
CREATE INDEX IF NOT EXISTS idx_fulfillment_tasks_order_item ON public.fulfillment_tasks (order_item_id);
CREATE INDEX IF NOT EXISTS idx_fulfillment_tasks_source ON public.fulfillment_tasks (inventory_source_id);

CREATE INDEX IF NOT EXISTS idx_cod_ledger_rider ON public.cod_ledger (rider_id);
CREATE INDEX IF NOT EXISTS idx_cod_ledger_status ON public.cod_ledger (status);

CREATE INDEX IF NOT EXISTS idx_returns_refunds_order ON public.returns_refunds (order_id);
CREATE INDEX IF NOT EXISTS idx_returns_refunds_customer ON public.returns_refunds (customer_id);

-- ============================================================================
-- 5. ROW LEVEL SECURITY
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fulfillment_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cod_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.returns_refunds ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- profiles --
DROP POLICY IF EXISTS profiles_admin_all ON public.profiles;
CREATE POLICY profiles_admin_all ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- ------------------------------------------------------------------- zones --
DROP POLICY IF EXISTS zones_select_open ON public.zones;
CREATE POLICY zones_select_open ON public.zones
  FOR SELECT TO anon, authenticated
  USING (is_open);

DROP POLICY IF EXISTS zones_admin_all ON public.zones;
CREATE POLICY zones_admin_all ON public.zones
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -------------------------------------------------------------- categories --
DROP POLICY IF EXISTS categories_select_active ON public.categories;
CREATE POLICY categories_select_active ON public.categories
  FOR SELECT TO anon, authenticated
  USING (is_active);

DROP POLICY IF EXISTS categories_admin_all ON public.categories;
CREATE POLICY categories_admin_all ON public.categories
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------- suppliers --
DROP POLICY IF EXISTS suppliers_admin_all ON public.suppliers;
CREATE POLICY suppliers_admin_all ON public.suppliers
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------- products --
DROP POLICY IF EXISTS products_admin_all ON public.products;
CREATE POLICY products_admin_all ON public.products
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -------------------------------------------------------- inventory_sources --
DROP POLICY IF EXISTS inventory_sources_admin_all ON public.inventory_sources;
CREATE POLICY inventory_sources_admin_all ON public.inventory_sources
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------- orders --
DROP POLICY IF EXISTS orders_admin_all ON public.orders;
CREATE POLICY orders_admin_all ON public.orders
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS orders_select_customer_own ON public.orders;
CREATE POLICY orders_select_customer_own ON public.orders
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid());

DROP POLICY IF EXISTS orders_select_rider_assigned ON public.orders;
CREATE POLICY orders_select_rider_assigned ON public.orders
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid());

-- -------------------------------------------------------------- order_items --
DROP POLICY IF EXISTS order_items_admin_all ON public.order_items;
CREATE POLICY order_items_admin_all ON public.order_items
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS order_items_select_customer_own ON public.order_items;
CREATE POLICY order_items_select_customer_own ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id = order_items.order_id
        AND o.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS order_items_select_rider_assigned ON public.order_items;
CREATE POLICY order_items_select_rider_assigned ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id = order_items.order_id
        AND o.rider_id = auth.uid()
    )
  );

-- ------------------------------------------------------- fulfillment_tasks --
DROP POLICY IF EXISTS fulfillment_tasks_admin_all ON public.fulfillment_tasks;
CREATE POLICY fulfillment_tasks_admin_all ON public.fulfillment_tasks
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- --------------------------------------------------------------- cod_ledger --
DROP POLICY IF EXISTS cod_ledger_admin_all ON public.cod_ledger;
CREATE POLICY cod_ledger_admin_all ON public.cod_ledger
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS cod_ledger_select_rider_own ON public.cod_ledger;
CREATE POLICY cod_ledger_select_rider_own ON public.cod_ledger
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid());

-- ---------------------------------------------------------- returns_refunds --
DROP POLICY IF EXISTS returns_refunds_admin_all ON public.returns_refunds;
CREATE POLICY returns_refunds_admin_all ON public.returns_refunds
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS returns_refunds_select_customer_own ON public.returns_refunds;
CREATE POLICY returns_refunds_select_customer_own ON public.returns_refunds
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid());

DROP POLICY IF EXISTS returns_refunds_insert_customer_own ON public.returns_refunds;
CREATE POLICY returns_refunds_insert_customer_own ON public.returns_refunds
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND status = 'requested'
    AND EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id = returns_refunds.order_id
        AND o.customer_id = auth.uid()
    )
  );

-- ============================================================================
-- 6. ATOMIC RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- place_cod_order
-- Validates the caller, zone, and live product prices; reserves stock with
-- own-stock-first / lowest-supplier-cost ordering; writes order, items, and
-- split fulfillment tasks in one transaction.
-- ----------------------------------------------------------------------------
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

  v_distance_method := CASE
    WHEN lower(COALESCE(p_distance_method, 'osrm')) IN ('osrm', 'haversine')
      THEN lower(p_distance_method)
    ELSE 'osrm'
  END;

  v_distance := GREATEST(COALESCE(p_distance_km, 0), 0);

  -- Distance can never be shorter than the straight line from the zone hub.
  IF p_delivery_lat IS NOT NULL AND p_delivery_lng IS NOT NULL THEN
    v_distance := GREATEST(
      v_distance,
      public.haversine_km(
        v_zone.hub_lat,
        v_zone.hub_lng,
        p_delivery_lat,
        p_delivery_lng
      )::numeric
    );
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

  IF v_subtotal < v_zone.min_order_amount THEN
    RAISE EXCEPTION 'Minimum order for % is ৳%',
      v_zone.name, v_zone.min_order_amount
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

-- ----------------------------------------------------------------------------
-- complete_rider_delivery
-- Rider-only settlement: verifies assignment/status/amount, deducts stock and
-- reservations, marks the order delivered, and records the COD ledger row.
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
  );

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'delivered',
    'payment_status', 'collected_by_rider',
    'collected_amount', p_collected_amount
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- cancel_order_and_release_stock
-- Customer may cancel a pending order; an admin may cancel anything that is
-- not delivered/cancelled. Releases every reservation and logs the reason.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_order_and_release_stock(
  p_order_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_reason text := btrim(COALESCE(p_reason, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF v_reason = '' THEN
    RAISE EXCEPTION 'A cancellation reason is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    (v_order.customer_id = v_uid AND v_order.status = 'pending')
    OR (
      public.is_admin()
      AND v_order.status NOT IN ('delivered', 'cancelled')
    )
  ) THEN
    RAISE EXCEPTION 'You are not allowed to cancel this order'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.inventory_sources AS s
  SET reserved_qty = GREATEST(s.reserved_qty - task.qty, 0),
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
  SET status = 'cancelled',
      admin_notes = CASE
        WHEN admin_notes IS NULL OR admin_notes = '' THEN
          'Cancelled: ' || v_reason
        ELSE
          admin_notes || E'\n' || 'Cancelled: ' || v_reason
      END
  WHERE id = p_order_id;

  INSERT INTO public.returns_refunds (
    order_id,
    customer_id,
    type,
    reason,
    status,
    refund_amount,
    admin_decision_note
  )
  VALUES (
    p_order_id,
    v_order.customer_id,
    'cancellation',
    v_reason,
    'approved',
    0,
    'Auto-approved by cancel_order_and_release_stock'
  );

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'cancelled',
    'reason', v_reason
  );
END;
$$;

-- ============================================================================
-- 7. PRIVILEGES
--    RLS remains the row-level boundary; these grants only open the surface
--    the policies are designed to police.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

REVOKE ALL ON TABLE
  public.profiles,
  public.zones,
  public.suppliers,
  public.categories,
  public.products,
  public.inventory_sources,
  public.orders,
  public.order_items,
  public.fulfillment_tasks,
  public.cod_ledger,
  public.returns_refunds
FROM anon, authenticated;

-- Storefront surfaces.
GRANT SELECT ON public.public_products_view TO anon, authenticated;
GRANT SELECT ON public.zones, public.categories TO anon, authenticated;

-- Authenticated surface. RLS narrows each role to its own rows; only admins
-- pass the admin policies on supplier/cost/fulfillment tables.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles,
  public.zones,
  public.suppliers,
  public.categories,
  public.products,
  public.inventory_sources,
  public.orders,
  public.order_items,
  public.fulfillment_tasks,
  public.cod_ledger,
  public.returns_refunds
TO authenticated;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.haversine_km(
  double precision, double precision, double precision, double precision
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_profile_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.touch_updated_at() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.place_cod_order(
  text, text, uuid, text, jsonb, double precision, double precision, numeric, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_cod_order(
  text, text, uuid, text, jsonb, double precision, double precision, numeric, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.complete_rider_delivery(uuid, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_rider_delivery(uuid, numeric)
  TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_order_and_release_stock(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_release_stock(uuid, text)
  TO authenticated;

-- ============================================================================
-- 8. CHITTAGONG SEED DATA
-- ============================================================================

INSERT INTO public.zones (
  name,
  areas_description,
  base_fee,
  per_km_rate,
  min_order_amount,
  free_delivery_min,
  hub_lat,
  hub_lng
)
VALUES
  (
    'Zone 1 — GEC / Panchlaish / O.R. Nizam Road',
    'GEC Circle, Panchlaish, O.R. Nizam Road, Mehedibag',
    30, 5, 100, 500, 22.3591, 91.8215
  ),
  (
    'Zone 2 — Muradpur / Chawkbazar / Sholoshahar',
    'Muradpur, Chawkbazar, Sholoshahar, Bahaddarhat',
    40, 6, 150, 700, 22.3591, 91.8215
  ),
  (
    'Zone 3 — Agrabad / Kotwali / Anderkilla',
    'Agrabad, Kotwali, Anderkilla, Chittagong Port',
    50, 6, 150, 800, 22.3591, 91.8215
  ),
  (
    'Zone 4 — Khulshi / Nasirabad / Pahartali',
    'Khulshi, Nasirabad, Pahartali, Foy''s Lake',
    45, 6, 150, 700, 22.3591, 91.8215
  ),
  (
    'Zone 5 — Halishahar / Bandar / Postogola',
    'Halishahar, Bandar, Postogola, South Halishahar',
    55, 7, 200, 900, 22.3591, 91.8215
  ),
  (
    'Zone 6 — Sitakunda / Mirsharai / Bhatiari',
    'Sitakunda, Mirsharai, Bhatiari, Barabkunda',
    80, 8, 300, NULL, 22.3591, 91.8215
  ),
  (
    'Zone 7 — Patiya / Anwara / Banshkhali',
    'Patiya, Anwara, Banshkhali, Chandanaish',
    80, 8, 300, NULL, 22.3591, 91.8215
  ),
  (
    'Zone 8 — EPZ / Patenga / Airport',
    'EPZ, Patenga, Shah Amanat Airport, Patenga Sea Beach',
    60, 7, 200, 900, 22.3591, 91.8215
  )
ON CONFLICT DO NOTHING;

INSERT INTO public.categories (name, slug, sort_order)
VALUES
  ('Staples & Groceries', 'groceries', 1),
  ('Fresh Vegetables & Fruits', 'fresh-produce', 2),
  ('Meat, Fish & Eggs', 'meat-fish', 3),
  ('Dairy & Bakery', 'dairy-bakery', 4),
  ('Household Essentials', 'household', 5)
ON CONFLICT DO NOTHING;
