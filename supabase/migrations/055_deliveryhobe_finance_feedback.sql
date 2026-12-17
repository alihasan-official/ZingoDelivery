-- ============================================================================
-- 055_deliveryhobe_finance_feedback.sql
--
-- DeliveryHobe Phase 6A finance and support: COD collection records, rider
-- earnings ledger, complaints and delivery feedback.
--
-- Additive and idempotent; run after 054_deliveryhobe_orders.sql.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. COD collections
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_cod_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.dh_orders (id) ON DELETE RESTRICT,
  rider_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  expected_amount numeric(10, 2) NOT NULL CHECK (expected_amount >= 0),
  collected_amount numeric(10, 2) NOT NULL DEFAULT 0 CHECK (collected_amount >= 0),
  deposited_amount numeric(10, 2) NOT NULL DEFAULT 0 CHECK (deposited_amount >= 0),
  status text NOT NULL DEFAULT 'pending_collection'
    CHECK (status IN ('pending_collection', 'collected', 'pending_deposit', 'reconciled', 'disputed')),
  collected_at timestamptz,
  deposited_at timestamptz,
  reconciled_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dh_cod_collections_collected_cap CHECK (collected_amount <= expected_amount),
  CONSTRAINT dh_cod_collections_deposit_cap CHECK (deposited_amount <= collected_amount)
);

CREATE INDEX IF NOT EXISTS dh_cod_collections_rider_idx
  ON public.dh_cod_collections (rider_id, status);
CREATE INDEX IF NOT EXISTS dh_cod_collections_status_idx
  ON public.dh_cod_collections (status, created_at);

DROP TRIGGER IF EXISTS dh_cod_collections_touch_updated_at ON public.dh_cod_collections;
CREATE TRIGGER dh_cod_collections_touch_updated_at
  BEFORE UPDATE ON public.dh_cod_collections
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Rider earnings ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_rider_earnings_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.dh_orders (id) ON DELETE SET NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('delivery_earning', 'bonus', 'adjustment', 'payout')),
  amount numeric(10, 2) NOT NULL CHECK (amount <> 0),
  currency text NOT NULL DEFAULT 'BDT' CHECK (currency = 'BDT'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'available', 'paid', 'reversed')),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz,
  paid_at timestamptz
);

CREATE INDEX IF NOT EXISTS dh_rider_earnings_rider_idx
  ON public.dh_rider_earnings_ledger (rider_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS dh_rider_earnings_order_idx
  ON public.dh_rider_earnings_ledger (order_id);
CREATE UNIQUE INDEX IF NOT EXISTS dh_rider_earnings_one_delivery_per_order_idx
  ON public.dh_rider_earnings_ledger (order_id)
  WHERE entry_type = 'delivery_earning' AND order_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Complaints
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES public.dh_orders (id) ON DELETE SET NULL,
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  rider_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  category text NOT NULL
    CHECK (category IN ('late_delivery', 'damaged_item', 'rider_behavior', 'payment', 'other')),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'rejected')),
  resolution_note text CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 2000),
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dh_complaints_customer_idx
  ON public.dh_complaints (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS dh_complaints_status_idx
  ON public.dh_complaints (status, created_at);
CREATE INDEX IF NOT EXISTS dh_complaints_order_idx
  ON public.dh_complaints (order_id);

DROP TRIGGER IF EXISTS dh_complaints_touch_updated_at ON public.dh_complaints;
CREATE TRIGGER dh_complaints_touch_updated_at
  BEFORE UPDATE ON public.dh_complaints
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_touch_updated_at();

CREATE OR REPLACE FUNCTION public.dh_validate_complaint()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.dh_orders%ROWTYPE;
BEGIN
  IF NEW.order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.dh_orders WHERE id = NEW.order_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Complaint order was not found' USING ERRCODE = '23503';
    END IF;
    IF v_order.customer_id <> NEW.customer_id THEN
      RAISE EXCEPTION 'Complaint order does not belong to this customer'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dh_complaints_validate ON public.dh_complaints;
CREATE TRIGGER dh_complaints_validate
  BEFORE INSERT OR UPDATE ON public.dh_complaints
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_validate_complaint();

-- ---------------------------------------------------------------------------
-- 4. Delivery feedback
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.dh_orders (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  rider_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  rider_rating smallint CHECK (rider_rating IS NULL OR rider_rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dh_feedback_rider_idx
  ON public.dh_feedback (rider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS dh_feedback_customer_idx
  ON public.dh_feedback (customer_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.dh_validate_feedback()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.dh_orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.dh_orders WHERE id = NEW.order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Feedback order was not found' USING ERRCODE = '23503';
  END IF;
  IF v_order.customer_id <> NEW.customer_id THEN
    RAISE EXCEPTION 'Feedback order does not belong to this customer'
      USING ERRCODE = '42501';
  END IF;
  IF v_order.status <> 'delivered' THEN
    RAISE EXCEPTION 'Feedback can only be submitted for delivered orders'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.rider_id IS NULL THEN
    NEW.rider_id := v_order.rider_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dh_feedback_validate ON public.dh_feedback;
CREATE TRIGGER dh_feedback_validate
  BEFORE INSERT ON public.dh_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_validate_feedback();
