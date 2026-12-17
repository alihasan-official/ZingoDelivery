-- ============================================================================
-- 054_deliveryhobe_orders.sql
--
-- DeliveryHobe Phase 6A orders: delivery orders, immutable status history,
-- rider assignment/claim records and pickup/delivery proof metadata.
--
-- Additive and idempotent; run after 053_deliveryhobe_foundation.sql.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Orders
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text NOT NULL UNIQUE
    DEFAULT ('DH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  rider_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT dh_orders_status_check
    CHECK (status IN ('pending', 'accepted', 'picked_up', 'delivered', 'cancelled')),
  service_area_id uuid REFERENCES public.dh_service_areas (id) ON DELETE SET NULL,
  fee_quote_id uuid NOT NULL REFERENCES public.dh_fee_quotes (id) ON DELETE RESTRICT,
  pickup_address_id uuid REFERENCES public.dh_customer_addresses (id) ON DELETE SET NULL,
  dropoff_address_id uuid REFERENCES public.dh_customer_addresses (id) ON DELETE SET NULL,
  pickup_address_text text NOT NULL CHECK (char_length(trim(pickup_address_text)) BETWEEN 5 AND 500),
  dropoff_address_text text NOT NULL CHECK (char_length(trim(dropoff_address_text)) BETWEEN 5 AND 500),
  pickup_lat double precision CHECK (pickup_lat IS NULL OR pickup_lat BETWEEN -90 AND 90),
  pickup_lng double precision CHECK (pickup_lng IS NULL OR pickup_lng BETWEEN -180 AND 180),
  dropoff_lat double precision CHECK (dropoff_lat IS NULL OR dropoff_lat BETWEEN -90 AND 90),
  dropoff_lng double precision CHECK (dropoff_lng IS NULL OR dropoff_lng BETWEEN -180 AND 180),
  package_description text NOT NULL CHECK (char_length(trim(package_description)) BETWEEN 2 AND 1000),
  package_weight_kg numeric(6, 2) CHECK (package_weight_kg IS NULL OR (package_weight_kg > 0 AND package_weight_kg <= 100)),
  package_category text NOT NULL DEFAULT 'parcel'
    CHECK (package_category IN ('parcel', 'document', 'food', 'grocery', 'medicine', 'other')),
  delivery_fee numeric(10, 2) NOT NULL CHECK (delivery_fee >= 0),
  cod_amount numeric(10, 2) NOT NULL DEFAULT 0 CHECK (cod_amount >= 0),
  total_collectable numeric(10, 2) NOT NULL DEFAULT 0 CHECK (total_collectable >= 0),
  payment_method text NOT NULL DEFAULT 'cod' CHECK (payment_method = 'cod'),
  rider_earning numeric(10, 2) NOT NULL DEFAULT 0 CHECK (rider_earning >= 0),
  customer_notes text CHECK (customer_notes IS NULL OR char_length(customer_notes) <= 1000),
  cancellation_reason text CHECK (cancellation_reason IS NULL OR char_length(cancellation_reason) <= 500),
  cancelled_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  accepted_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dh_orders_total_collectable_matches
    CHECK (total_collectable = delivery_fee + cod_amount),
  CONSTRAINT dh_orders_active_requires_rider
    CHECK (status NOT IN ('accepted', 'picked_up', 'delivered') OR rider_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS dh_orders_customer_idx
  ON public.dh_orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS dh_orders_rider_idx
  ON public.dh_orders (rider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS dh_orders_status_idx
  ON public.dh_orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS dh_orders_service_area_idx
  ON public.dh_orders (service_area_id, status);
CREATE INDEX IF NOT EXISTS dh_orders_pending_pool_idx
  ON public.dh_orders (service_area_id, created_at)
  WHERE status = 'pending' AND rider_id IS NULL;
CREATE INDEX IF NOT EXISTS dh_orders_fee_quote_idx
  ON public.dh_orders (fee_quote_id);

CREATE OR REPLACE FUNCTION public.dh_validate_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_quote public.dh_fee_quotes%ROWTYPE;
BEGIN
  IF NEW.total_collectable <> (NEW.delivery_fee + NEW.cod_amount) THEN
    RAISE EXCEPTION 'Order total_collectable must equal delivery_fee + cod_amount'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.rider_id IS NOT NULL THEN
      RAISE EXCEPTION 'New orders must start pending and unassigned'
        USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_quote
    FROM public.dh_fee_quotes
    WHERE id = NEW.fee_quote_id
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Fee quote not found' USING ERRCODE = '23503';
    END IF;
    IF v_quote.customer_id <> NEW.customer_id THEN
      RAISE EXCEPTION 'Fee quote does not belong to this customer'
        USING ERRCODE = '42501';
    END IF;
    IF v_quote.status <> 'active' OR v_quote.expires_at <= now() THEN
      RAISE EXCEPTION 'Fee quote is no longer active'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.delivery_fee <> v_quote.total_fee THEN
      RAISE EXCEPTION 'Order delivery fee must match its fee quote'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public.dh_fee_quotes
    SET status = 'accepted'
    WHERE id = NEW.fee_quote_id AND status = 'active';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Fee quote could not be accepted'
        USING ERRCODE = '40001';
    END IF;
  END IF;

  IF NEW.status IN ('accepted', 'picked_up', 'delivered') AND NEW.rider_id IS NULL THEN
    RAISE EXCEPTION 'Active/delivered orders require an assigned rider'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dh_orders_validate ON public.dh_orders;
CREATE TRIGGER dh_orders_validate
  BEFORE INSERT OR UPDATE ON public.dh_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_validate_order();

DROP TRIGGER IF EXISTS dh_orders_touch_updated_at ON public.dh_orders;
CREATE TRIGGER dh_orders_touch_updated_at
  BEFORE UPDATE ON public.dh_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Order status history (append-only through RPCs)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.dh_orders (id) ON DELETE CASCADE,
  from_status text CHECK (from_status IS NULL OR from_status IN ('pending', 'accepted', 'picked_up', 'delivered', 'cancelled')),
  to_status text NOT NULL CHECK (to_status IN ('pending', 'accepted', 'picked_up', 'delivered', 'cancelled')),
  changed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('customer', 'rider', 'admin', 'system')),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dh_order_status_history_order_idx
  ON public.dh_order_status_history (order_id, created_at);

-- ---------------------------------------------------------------------------
-- 3. Assignment and claiming
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_order_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.dh_orders (id) ON DELETE CASCADE,
  rider_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  assignment_method text NOT NULL CHECK (assignment_method IN ('claim', 'admin_assign', 'auto_assign')),
  assigned_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled', 'completed')),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  ended_reason text CHECK (ended_reason IS NULL OR char_length(ended_reason) <= 500)
);

CREATE UNIQUE INDEX IF NOT EXISTS dh_order_assignments_one_active_order_idx
  ON public.dh_order_assignments (order_id)
  WHERE status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS dh_order_assignments_one_active_rider_idx
  ON public.dh_order_assignments (rider_id)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS dh_order_assignments_order_idx
  ON public.dh_order_assignments (order_id, claimed_at DESC);
CREATE INDEX IF NOT EXISTS dh_order_assignments_rider_idx
  ON public.dh_order_assignments (rider_id, claimed_at DESC);

-- ---------------------------------------------------------------------------
-- 4. Pickup and delivery proof metadata
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_order_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.dh_orders (id) ON DELETE CASCADE,
  rider_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  proof_type text NOT NULL CHECK (proof_type IN ('pickup', 'delivery')),
  photo_path text CHECK (photo_path IS NULL OR char_length(photo_path) <= 500),
  signature_path text CHECK (signature_path IS NULL OR char_length(signature_path) <= 500),
  otp_verified boolean NOT NULL DEFAULT false,
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  captured_lat double precision CHECK (captured_lat IS NULL OR captured_lat BETWEEN -90 AND 90),
  captured_lng double precision CHECK (captured_lng IS NULL OR captured_lng BETWEEN -180 AND 180),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dh_order_proofs_evidence_required
    CHECK (photo_path IS NOT NULL OR signature_path IS NOT NULL OR otp_verified)
);

CREATE INDEX IF NOT EXISTS dh_order_proofs_order_idx
  ON public.dh_order_proofs (order_id, proof_type, created_at DESC);
CREATE INDEX IF NOT EXISTS dh_order_proofs_rider_idx
  ON public.dh_order_proofs (rider_id, created_at DESC);
