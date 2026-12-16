-- ============================================================================
-- 052_five_panel_operations.sql
--
-- Adds Merchant and Support roles, merchant storefront ownership, promo codes,
-- support credits, merchant settlements, immutable audit logs, and bounded
-- support/merchant RPCs. Additive and idempotent; run after 051.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Role model helpers and expanded profile role constraint
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('customer', 'admin', 'rider', 'merchant', 'support'));

CREATE OR REPLACE FUNCTION public.is_support()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'support' AND is_active
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_support(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_user_id AND role = 'support' AND is_active
  );
$$;

CREATE OR REPLACE FUNCTION public.is_merchant()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'merchant' AND is_active
  );
$$;

REVOKE ALL ON FUNCTION public.is_support() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_support(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_merchant() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_support() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_support(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_merchant() TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Merchants, catalog ownership, order ownership
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.merchants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES public.profiles (id) ON DELETE CASCADE,
  store_name text NOT NULL
    CONSTRAINT merchants_store_name_check CHECK (char_length(store_name) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE,
  description text,
  phone text,
  address text,
  area text,
  logo_url text,
  cover_url text,
  opening_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  prep_time_minutes integer NOT NULL DEFAULT 20
    CONSTRAINT merchants_prep_time_check CHECK (prep_time_minutes BETWEEN 0 AND 240),
  commission_rate numeric(5, 2) NOT NULL DEFAULT 10
    CONSTRAINT merchants_commission_check CHECK (commission_rate BETWEEN 0 AND 100),
  is_active boolean NOT NULL DEFAULT false,
  is_suspended boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.merchant_owns(p_merchant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_merchant_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.merchants AS m
    WHERE m.id = p_merchant_id AND m.owner_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.merchant_owns(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merchant_owns(uuid) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_merchants_owner ON public.merchants (owner_id);
CREATE INDEX IF NOT EXISTS idx_merchants_active ON public.merchants (is_active, is_suspended);

DROP TRIGGER IF EXISTS merchants_touch_updated_at ON public.merchants;
CREATE TRIGGER merchants_touch_updated_at
  BEFORE UPDATE ON public.merchants
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS merchant_id uuid REFERENCES public.merchants (id) ON DELETE SET NULL;
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS merchant_id uuid REFERENCES public.merchants (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promo_code text,
  ADD COLUMN IF NOT EXISTS discount_amount numeric(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS merchant_prep_minutes integer,
  ADD COLUMN IF NOT EXISTS merchant_note text,
  ADD COLUMN IF NOT EXISTS accepted_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_discount_amount_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_discount_amount_check
      CHECK (discount_amount >= 0 AND discount_amount <= subtotal);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_merchant_prep_minutes_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_merchant_prep_minutes_check
      CHECK (merchant_prep_minutes IS NULL OR merchant_prep_minutes BETWEEN 0 AND 240);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_merchant ON public.products (merchant_id);
CREATE INDEX IF NOT EXISTS idx_orders_merchant ON public.orders (merchant_id, created_at DESC);

-- Keep one merchant per order. Merchant orders cannot mix merchants or
-- platform-owned products, so both parties always have an unambiguous owner.
CREATE OR REPLACE FUNCTION public.assign_order_merchant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_merchant uuid;
BEGIN
  SELECT merchant_id INTO v_merchant
  FROM public.products WHERE id = NEW.product_id;

  IF v_merchant IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.merchants
    WHERE id = v_merchant
      AND is_active
      AND NOT is_suspended
  ) THEN
    RAISE EXCEPTION 'This store is not accepting orders right now'
      USING ERRCODE = '22023';
  END IF;

  IF v_merchant IS NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.order_items AS oi
      JOIN public.products AS p ON p.id = oi.product_id
      WHERE oi.order_id = NEW.order_id
        AND oi.id <> NEW.id
        AND p.merchant_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Orders can include products from one merchant at a time'
        USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_items AS oi
    LEFT JOIN public.products AS p ON p.id = oi.product_id
    WHERE oi.order_id = NEW.order_id
      AND oi.id <> NEW.id
      AND p.merchant_id IS DISTINCT FROM v_merchant
  ) THEN
    RAISE EXCEPTION 'Orders can include products from one merchant at a time'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET merchant_id = v_merchant
  WHERE id = NEW.order_id
    AND merchant_id IS NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS order_items_assign_merchant ON public.order_items;
CREATE TRIGGER order_items_assign_merchant
  AFTER INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.assign_order_merchant();

-- ---------------------------------------------------------------------------
-- 3. Promo codes, redemptions, support credits, settlements
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.promos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE
    CONSTRAINT promos_code_check CHECK (code = upper(code) AND char_length(code) BETWEEN 3 AND 32),
  description text,
  discount_type text NOT NULL
    CONSTRAINT promos_discount_type_check CHECK (discount_type IN ('percent', 'fixed')),
  discount_value numeric(10, 2) NOT NULL
    CONSTRAINT promos_discount_value_check CHECK (discount_value > 0),
  min_order_amount numeric(10, 2) NOT NULL DEFAULT 0
    CONSTRAINT promos_min_order_check CHECK (min_order_amount >= 0),
  max_discount numeric(10, 2)
    CONSTRAINT promos_max_discount_check CHECK (max_discount IS NULL OR max_discount > 0),
  merchant_id uuid REFERENCES public.merchants (id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit integer
    CONSTRAINT promos_usage_limit_check CHECK (usage_limit IS NULL OR usage_limit > 0),
  used_count integer NOT NULL DEFAULT 0
    CONSTRAINT promos_used_count_check CHECK (used_count >= 0),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT promos_window_check CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
  CONSTRAINT promos_percent_cap_check CHECK (discount_type <> 'percent' OR discount_value <= 100)
);

CREATE INDEX IF NOT EXISTS idx_promos_merchant ON public.promos (merchant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_promos_active ON public.promos (is_active, starts_at, ends_at);

DROP TRIGGER IF EXISTS promos_touch_updated_at ON public.promos;
CREATE TRIGGER promos_touch_updated_at
  BEFORE UPDATE ON public.promos
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.promo_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_id uuid NOT NULL REFERENCES public.promos (id) ON DELETE RESTRICT,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  discount_amount numeric(10, 2) NOT NULL
    CONSTRAINT promo_redemptions_amount_check CHECK (discount_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_promo ON public.promo_redemptions (promo_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.store_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders (id) ON DELETE SET NULL,
  amount numeric(10, 2) NOT NULL
    CONSTRAINT store_credits_amount_check CHECK (amount > 0 AND amount <= 2000),
  reason text NOT NULL
    CONSTRAINT store_credits_reason_check CHECK (char_length(reason) BETWEEN 3 AND 300),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_credits_customer ON public.store_credits (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.merchant_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants (id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  gross_amount numeric(12, 2) NOT NULL
    CONSTRAINT merchant_settlements_gross_check CHECK (gross_amount >= 0),
  commission_amount numeric(12, 2) NOT NULL
    CONSTRAINT merchant_settlements_commission_check CHECK (commission_amount >= 0),
  net_amount numeric(12, 2) NOT NULL
    CONSTRAINT merchant_settlements_net_check CHECK (net_amount >= 0),
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT merchant_settlements_status_check CHECK (status IN ('pending', 'approved', 'paid')),
  note text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  approved_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT merchant_settlements_period_check CHECK (period_end >= period_start),
  CONSTRAINT merchant_settlements_total_check
    CHECK (round(gross_amount - commission_amount, 2) = net_amount)
);

CREATE INDEX IF NOT EXISTS idx_merchant_settlements_merchant
  ON public.merchant_settlements (merchant_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 4. Support tickets: internal notes, priority, assignment, linked order
-- ---------------------------------------------------------------------------
ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general';

ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_priority_check;
ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_priority_check
  CHECK (priority IN ('low', 'normal', 'high', 'urgent'));

ALTER TABLE public.support_messages
  ADD COLUMN IF NOT EXISTS is_internal boolean NOT NULL DEFAULT false;

ALTER TABLE public.support_messages DROP CONSTRAINT IF EXISTS support_messages_role_check;
ALTER TABLE public.support_messages
  ADD CONSTRAINT support_messages_role_check
  CHECK (sender_role IN ('customer', 'admin', 'rider', 'merchant', 'support'));

CREATE INDEX IF NOT EXISTS idx_support_tickets_assigned
  ON public.support_tickets (assigned_to, status);

-- Customers own their tickets for reading/reopening, but routing fields
-- (assignment, priority, category, linked order) are staff-controlled.
CREATE OR REPLACE FUNCTION public.guard_support_ticket_customer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- System/service-role and staff writes pass through.
  IF auth.uid() IS NULL OR public.is_admin() OR public.is_support() THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.customer_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Tickets must belong to the signed-in customer'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.status <> 'open'
       OR NEW.priority <> 'normal'
       OR NEW.category <> 'general'
       OR NEW.assigned_to IS NOT NULL THEN
      RAISE EXCEPTION 'New tickets start open with normal priority'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.order_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.orders
      WHERE id = NEW.order_id AND customer_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'That order was not found on your account'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.order_id IS DISTINCT FROM OLD.order_id
       OR NEW.subject IS DISTINCT FROM OLD.subject
       OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
       OR NEW.priority IS DISTINCT FROM OLD.priority
       OR NEW.category IS DISTINCT FROM OLD.category THEN
      RAISE EXCEPTION 'Customers cannot change ticket routing or details'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NOT (
         OLD.status IN ('resolved', 'closed') AND NEW.status = 'open'
       ) THEN
      RAISE EXCEPTION 'Customers can only reopen resolved or closed tickets'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS support_tickets_guard_customer ON public.support_tickets;
CREATE TRIGGER support_tickets_guard_customer
  BEFORE INSERT OR UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.guard_support_ticket_customer();

-- ---------------------------------------------------------------------------
-- 5. Immutable audit logs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  actor_role text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT audit_logs_metadata_check CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs (actor_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.audit_row_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_new jsonb;
  v_old jsonb := '{}'::jsonb;
  v_meta jsonb := '{}'::jsonb;
  v_key text;
  v_keys text[] := ARRAY[
    'status', 'role', 'is_active', 'is_suspended', 'is_open', 'priority',
    'rider_id', 'merchant_id', 'assigned_to', 'sender_role', 'is_internal',
    'deposited_amount', 'refund_amount', 'amount', 'discount_amount',
    'total_payable', 'selling_price', 'code', 'net_amount', 'gross_amount',
    'commission_amount', 'type', 'decision', 'admin_decision_note'
  ];
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_new := '{}'::jsonb;
    v_old := to_jsonb(OLD);
  ELSIF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW);
  ELSE
    v_new := to_jsonb(NEW);
    v_old := to_jsonb(OLD);
  END IF;

  IF v_actor IS NOT NULL THEN
    SELECT role INTO v_role FROM public.profiles WHERE id = v_actor;
  ELSE
    v_role := 'system';
  END IF;

  v_meta := jsonb_build_object('operation', lower(TG_OP));

  FOREACH v_key IN ARRAY v_keys LOOP
    IF v_new ? v_key AND (TG_OP = 'INSERT' OR v_new -> v_key IS DISTINCT FROM v_old -> v_key) THEN
      v_meta := v_meta || jsonb_build_object(v_key, v_new -> v_key);
      IF TG_OP = 'UPDATE' AND v_old ? v_key THEN
        v_meta := v_meta || jsonb_build_object('previous_' || v_key, v_old -> v_key);
      END IF;
    END IF;
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    v_actor,
    v_role,
    TG_TABLE_NAME || '.' || lower(TG_OP),
    TG_TABLE_NAME,
    COALESCE(v_new ->> 'id', v_old ->> 'id'),
    v_meta
  );

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_logs_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are append-only and cannot be modified'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_no_update_delete ON public.audit_logs;
CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_immutable();

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_logs_admin_select ON public.audit_logs;
CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

REVOKE ALL ON public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

DROP TRIGGER IF EXISTS audit_profiles_change ON public.profiles;
CREATE TRIGGER audit_profiles_change
  AFTER UPDATE OF role, is_active ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_products_change ON public.products;
CREATE TRIGGER audit_products_change
  AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_merchants_change ON public.merchants;
CREATE TRIGGER audit_merchants_change
  AFTER INSERT OR UPDATE OR DELETE ON public.merchants
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_orders_change ON public.orders;
CREATE TRIGGER audit_orders_change
  AFTER INSERT OR UPDATE OF
    status, payment_status, rider_id, trip_id, merchant_id, promo_code,
    discount_amount, total_payable, accepted_at, merchant_prep_minutes,
    merchant_note, admin_notes, ready_at, delivered_at, proof_photo_path,
    proof_attached_at
  ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_promos_change ON public.promos;
CREATE TRIGGER audit_promos_change
  AFTER INSERT OR UPDATE OR DELETE ON public.promos
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_promo_redemptions_insert ON public.promo_redemptions;
CREATE TRIGGER audit_promo_redemptions_insert
  AFTER INSERT ON public.promo_redemptions
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_zones_change ON public.zones;
CREATE TRIGGER audit_zones_change
  AFTER INSERT OR UPDATE OR DELETE ON public.zones
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_cod_ledger_change ON public.cod_ledger;
CREATE TRIGGER audit_cod_ledger_change
  AFTER INSERT OR UPDATE ON public.cod_ledger
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_returns_change ON public.returns_refunds;
CREATE TRIGGER audit_returns_change
  AFTER INSERT OR UPDATE ON public.returns_refunds
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_support_tickets_change ON public.support_tickets;
CREATE TRIGGER audit_support_tickets_change
  AFTER INSERT OR UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_support_messages_insert ON public.support_messages;
CREATE TRIGGER audit_support_messages_insert
  AFTER INSERT ON public.support_messages
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_store_credits_insert ON public.store_credits;
CREATE TRIGGER audit_store_credits_insert
  AFTER INSERT ON public.store_credits
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_settlements_change ON public.merchant_settlements;
CREATE TRIGGER audit_settlements_change
  AFTER INSERT OR UPDATE ON public.merchant_settlements
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_rider_issues_update ON public.rider_issue_reports;
CREATE TRIGGER audit_rider_issues_update
  AFTER UPDATE ON public.rider_issue_reports
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- ---------------------------------------------------------------------------
-- 6. Row level security for the new panels
-- ---------------------------------------------------------------------------
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_settlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS merchants_admin_all ON public.merchants;
CREATE POLICY merchants_admin_all ON public.merchants
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS merchants_owner_select ON public.merchants;
CREATE POLICY merchants_owner_select ON public.merchants
  FOR SELECT TO authenticated
  USING (public.is_merchant() AND owner_id = auth.uid());

DROP POLICY IF EXISTS merchants_support_select ON public.merchants;
CREATE POLICY merchants_support_select ON public.merchants
  FOR SELECT TO authenticated
  USING (public.is_support());

REVOKE ALL ON public.merchants FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.merchants TO authenticated;

DROP POLICY IF EXISTS promos_admin_all ON public.promos;
CREATE POLICY promos_admin_all ON public.promos
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS promos_merchant_own ON public.promos;
DROP POLICY IF EXISTS promos_merchant_select ON public.promos;
CREATE POLICY promos_merchant_select ON public.promos
  FOR SELECT TO authenticated
  USING (
    public.is_merchant()
    AND merchant_id IS NOT NULL
    AND public.merchant_owns(merchant_id)
  );

DROP POLICY IF EXISTS promos_merchant_insert ON public.promos;
CREATE POLICY promos_merchant_insert ON public.promos
  FOR INSERT TO authenticated
  WITH CHECK (
    merchant_id IS NOT NULL
    AND public.is_merchant()
    AND public.merchant_owns(merchant_id)
    AND created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = promos.merchant_id
        AND NOT m.is_suspended
    )
  );

DROP POLICY IF EXISTS promos_merchant_update ON public.promos;
CREATE POLICY promos_merchant_update ON public.promos
  FOR UPDATE TO authenticated
  USING (
    merchant_id IS NOT NULL
    AND public.is_merchant()
    AND public.merchant_owns(merchant_id)
    AND created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = promos.merchant_id
        AND NOT m.is_suspended
    )
  )
  WITH CHECK (
    merchant_id IS NOT NULL
    AND public.is_merchant()
    AND public.merchant_owns(merchant_id)
    AND created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = promos.merchant_id
        AND NOT m.is_suspended
    )
  );

DROP POLICY IF EXISTS promos_merchant_delete ON public.promos;
CREATE POLICY promos_merchant_delete ON public.promos
  FOR DELETE TO authenticated
  USING (
    merchant_id IS NOT NULL
    AND public.is_merchant()
    AND public.merchant_owns(merchant_id)
    AND created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = promos.merchant_id
        AND NOT m.is_suspended
    )
  );

DROP POLICY IF EXISTS promos_support_select ON public.promos;
CREATE POLICY promos_support_select ON public.promos
  FOR SELECT TO authenticated
  USING (public.is_support());

REVOKE ALL ON public.promos FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promos TO authenticated;

DROP POLICY IF EXISTS promo_redemptions_admin_select ON public.promo_redemptions;
CREATE POLICY promo_redemptions_admin_select ON public.promo_redemptions
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS promo_redemptions_merchant_select ON public.promo_redemptions;
CREATE POLICY promo_redemptions_merchant_select ON public.promo_redemptions
  FOR SELECT TO authenticated
  USING (
    public.is_merchant()
    AND EXISTS (
      SELECT 1 FROM public.promos AS pr
      WHERE pr.id = promo_redemptions.promo_id
        AND public.merchant_owns(pr.merchant_id)
    )
  );

DROP POLICY IF EXISTS promo_redemptions_customer_select ON public.promo_redemptions;
CREATE POLICY promo_redemptions_customer_select ON public.promo_redemptions
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid());

REVOKE ALL ON public.promo_redemptions FROM PUBLIC, anon;
GRANT SELECT ON public.promo_redemptions TO authenticated;

DROP POLICY IF EXISTS store_credits_admin_select ON public.store_credits;
CREATE POLICY store_credits_admin_select ON public.store_credits
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS store_credits_support_select ON public.store_credits;
CREATE POLICY store_credits_support_select ON public.store_credits
  FOR SELECT TO authenticated
  USING (public.is_support());

DROP POLICY IF EXISTS store_credits_customer_select ON public.store_credits;
CREATE POLICY store_credits_customer_select ON public.store_credits
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid());

REVOKE ALL ON public.store_credits FROM PUBLIC, anon;
GRANT SELECT ON public.store_credits TO authenticated;

DROP POLICY IF EXISTS merchant_settlements_admin_all ON public.merchant_settlements;
CREATE POLICY merchant_settlements_admin_all ON public.merchant_settlements
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS merchant_settlements_merchant_select ON public.merchant_settlements;
CREATE POLICY merchant_settlements_merchant_select ON public.merchant_settlements
  FOR SELECT TO authenticated
  USING (public.is_merchant() AND public.merchant_owns(merchant_id));

DROP POLICY IF EXISTS merchant_settlements_support_select ON public.merchant_settlements;
CREATE POLICY merchant_settlements_support_select ON public.merchant_settlements
  FOR SELECT TO authenticated
  USING (public.is_support());

REVOKE ALL ON public.merchant_settlements FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.merchant_settlements TO authenticated;

-- Merchant product and stock ownership policies. Suspended stores keep
-- read-only visibility of their catalog; writes require an active merchant
-- account and a non-suspended store (approved or awaiting approval).
DROP POLICY IF EXISTS products_merchant_own ON public.products;
DROP POLICY IF EXISTS products_merchant_select ON public.products;
CREATE POLICY products_merchant_select ON public.products
  FOR SELECT TO authenticated
  USING (
    public.is_merchant()
    AND merchant_id IS NOT NULL
    AND public.merchant_owns(merchant_id)
  );

DROP POLICY IF EXISTS products_merchant_insert ON public.products;
CREATE POLICY products_merchant_insert ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (
    merchant_id IS NOT NULL
    AND public.is_merchant()
    AND public.merchant_owns(merchant_id)
    AND EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = products.merchant_id AND NOT m.is_suspended
    )
  );

DROP POLICY IF EXISTS products_merchant_update ON public.products;
CREATE POLICY products_merchant_update ON public.products
  FOR UPDATE TO authenticated
  USING (
    merchant_id IS NOT NULL
    AND public.is_merchant()
    AND public.merchant_owns(merchant_id)
    AND EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = products.merchant_id AND NOT m.is_suspended
    )
  )
  WITH CHECK (
    merchant_id IS NOT NULL
    AND public.is_merchant()
    AND public.merchant_owns(merchant_id)
    AND EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = products.merchant_id AND NOT m.is_suspended
    )
  );

DROP POLICY IF EXISTS products_merchant_delete ON public.products;
CREATE POLICY products_merchant_delete ON public.products
  FOR DELETE TO authenticated
  USING (
    merchant_id IS NOT NULL
    AND public.is_merchant()
    AND public.merchant_owns(merchant_id)
    AND EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = products.merchant_id AND NOT m.is_suspended
    )
  );

DROP POLICY IF EXISTS inventory_sources_merchant_own ON public.inventory_sources;
DROP POLICY IF EXISTS inventory_sources_merchant_select ON public.inventory_sources;
CREATE POLICY inventory_sources_merchant_select ON public.inventory_sources
  FOR SELECT TO authenticated
  USING (
    public.is_merchant()
    AND EXISTS (
      SELECT 1 FROM public.products AS p
      WHERE p.id = inventory_sources.product_id
        AND p.merchant_id IS NOT NULL
        AND public.merchant_owns(p.merchant_id)
    )
  );

DROP POLICY IF EXISTS inventory_sources_merchant_insert ON public.inventory_sources;
CREATE POLICY inventory_sources_merchant_insert ON public.inventory_sources
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_merchant()
    AND EXISTS (
      SELECT 1 FROM public.products AS p
      JOIN public.merchants AS m ON m.id = p.merchant_id
      WHERE p.id = inventory_sources.product_id
        AND p.merchant_id IS NOT NULL
        AND public.merchant_owns(p.merchant_id)
        AND NOT m.is_suspended
    )
  );

DROP POLICY IF EXISTS inventory_sources_merchant_update ON public.inventory_sources;
CREATE POLICY inventory_sources_merchant_update ON public.inventory_sources
  FOR UPDATE TO authenticated
  USING (
    public.is_merchant()
    AND EXISTS (
      SELECT 1 FROM public.products AS p
      JOIN public.merchants AS m ON m.id = p.merchant_id
      WHERE p.id = inventory_sources.product_id
        AND p.merchant_id IS NOT NULL
        AND public.merchant_owns(p.merchant_id)
        AND NOT m.is_suspended
    )
  )
  WITH CHECK (
    public.is_merchant()
    AND EXISTS (
      SELECT 1 FROM public.products AS p
      JOIN public.merchants AS m ON m.id = p.merchant_id
      WHERE p.id = inventory_sources.product_id
        AND p.merchant_id IS NOT NULL
        AND public.merchant_owns(p.merchant_id)
        AND NOT m.is_suspended
    )
  );

DROP POLICY IF EXISTS inventory_sources_merchant_delete ON public.inventory_sources;
CREATE POLICY inventory_sources_merchant_delete ON public.inventory_sources
  FOR DELETE TO authenticated
  USING (
    public.is_merchant()
    AND EXISTS (
      SELECT 1 FROM public.products AS p
      JOIN public.merchants AS m ON m.id = p.merchant_id
      WHERE p.id = inventory_sources.product_id
        AND p.merchant_id IS NOT NULL
        AND public.merchant_owns(p.merchant_id)
        AND NOT m.is_suspended
    )
  );

-- Merchant + support read access to orders and related operational rows.
DROP POLICY IF EXISTS orders_select_merchant_own ON public.orders;
CREATE POLICY orders_select_merchant_own ON public.orders
  FOR SELECT TO authenticated
  USING (
    public.is_merchant()
    AND merchant_id IS NOT NULL
    AND public.merchant_owns(merchant_id)
  );

DROP POLICY IF EXISTS orders_select_support ON public.orders;
CREATE POLICY orders_select_support ON public.orders
  FOR SELECT TO authenticated
  USING (public.is_support());

DROP POLICY IF EXISTS order_items_select_merchant_own ON public.order_items;
CREATE POLICY order_items_select_merchant_own ON public.order_items
  FOR SELECT TO authenticated
  USING (
    public.is_merchant()
    AND EXISTS (
      SELECT 1 FROM public.orders AS o
      WHERE o.id = order_items.order_id
        AND o.merchant_id IS NOT NULL
        AND public.merchant_owns(o.merchant_id)
    )
  );

DROP POLICY IF EXISTS order_items_select_support ON public.order_items;
CREATE POLICY order_items_select_support ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders AS o
      WHERE o.id = order_items.order_id
        AND (public.is_support() OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS order_status_events_select_support ON public.order_status_events;
CREATE POLICY order_status_events_select_support ON public.order_status_events
  FOR SELECT TO authenticated
  USING (
    public.is_support()
    OR (
      public.is_merchant()
      AND EXISTS (
        SELECT 1 FROM public.orders AS o
        WHERE o.id = order_status_events.order_id
          AND o.merchant_id IS NOT NULL
          AND public.merchant_owns(o.merchant_id)
      )
    )
  );

DROP POLICY IF EXISTS cod_ledger_select_support ON public.cod_ledger;
CREATE POLICY cod_ledger_select_support ON public.cod_ledger
  FOR SELECT TO authenticated
  USING (public.is_support());

DROP POLICY IF EXISTS returns_refunds_select_support ON public.returns_refunds;
CREATE POLICY returns_refunds_select_support ON public.returns_refunds
  FOR SELECT TO authenticated
  USING (public.is_support());

DROP POLICY IF EXISTS rider_issue_reports_select_support ON public.rider_issue_reports;
CREATE POLICY rider_issue_reports_select_support ON public.rider_issue_reports
  FOR SELECT TO authenticated
  USING (public.is_support());

DROP POLICY IF EXISTS order_reviews_select_support ON public.order_reviews;
CREATE POLICY order_reviews_select_support ON public.order_reviews
  FOR SELECT TO authenticated
  USING (public.is_support());

DROP POLICY IF EXISTS profiles_select_support ON public.profiles;
CREATE POLICY profiles_select_support ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_support());

-- Tickets and messages: support sees all rows and internal notes; customers
-- never see internal notes and cannot post them.
DROP POLICY IF EXISTS support_tickets_select ON public.support_tickets;
CREATE POLICY support_tickets_select ON public.support_tickets
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.is_admin()
    OR public.is_support()
  );

DROP POLICY IF EXISTS support_tickets_update ON public.support_tickets;
CREATE POLICY support_tickets_update ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin() OR public.is_support())
  WITH CHECK (customer_id = auth.uid() OR public.is_admin() OR public.is_support());

DROP POLICY IF EXISTS support_tickets_update_support ON public.support_tickets;
CREATE POLICY support_tickets_update_support ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (public.is_support())
  WITH CHECK (public.is_support());

DROP POLICY IF EXISTS support_messages_select ON public.support_messages;
CREATE POLICY support_messages_select ON public.support_messages
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR public.is_support()
    OR (
      NOT is_internal
      AND EXISTS (
        SELECT 1 FROM public.support_tickets AS t
        WHERE t.id = support_messages.ticket_id
          AND t.customer_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS support_messages_insert ON public.support_messages;
CREATE POLICY support_messages_insert ON public.support_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (
      (public.is_admin() AND sender_role = 'admin')
      OR (public.is_support() AND sender_role = 'support')
      OR (
        NOT public.is_admin()
        AND NOT public.is_support()
        AND NOT is_internal
        AND sender_role = 'customer'
        AND EXISTS (
          SELECT 1 FROM public.support_tickets AS t
          WHERE t.id = support_messages.ticket_id
            AND t.customer_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS notifications_insert ON public.notifications;
CREATE POLICY notifications_insert ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin()
    OR public.is_support()
    OR (
      type = 'support_new'
      AND (public.is_active_admin(user_id) OR public.is_active_support(user_id))
    )
  );

-- Support may view private delivery proofs read-only; uploads/deletes stay
-- restricted to the assigned rider/admin.
DROP POLICY IF EXISTS delivery_proofs_support_read ON storage.objects;
CREATE POLICY delivery_proofs_support_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND public.is_support()
    AND EXISTS (
      SELECT 1 FROM public.orders AS o
      WHERE o.id::text = (storage.foldername(name))[1]
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Order state machine + cancellation permissions (existing signatures)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_order_status(
  p_order_id uuid,
  p_to_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_allowed boolean := false;
  v_merchant boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF p_to_status NOT IN (
    'confirmed', 'preparing', 'ready_for_pickup',
    'out_for_delivery', 'delivered'
  ) THEN
    RAISE EXCEPTION 'Invalid target status: %', p_to_status
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  v_merchant := (
    v_order.merchant_id IS NOT NULL
    AND public.merchant_owns(v_order.merchant_id)
    AND public.is_merchant()
  );

  IF NOT (public.is_admin() OR v_merchant) THEN
    RAISE EXCEPTION 'Only admins or the owning merchant can change order status'
      USING ERRCODE = '42501';
  END IF;

  IF v_merchant AND NOT public.is_admin()
     AND p_to_status NOT IN ('preparing', 'ready_for_pickup') THEN
    RAISE EXCEPTION 'Merchants can only accept, prepare, or mark orders ready'
      USING ERRCODE = '42501';
  END IF;

  v_allowed := (
    (p_to_status = 'confirmed' AND v_order.status = 'pending')
    OR (p_to_status = 'preparing'
        AND v_order.status = 'confirmed')
    OR (p_to_status = 'ready_for_pickup'
        AND v_order.status IN ('confirmed', 'preparing'))
    OR (p_to_status = 'out_for_delivery'
        AND v_order.status = 'ready_for_pickup')
    OR (p_to_status = 'delivered' AND v_order.status = 'out_for_delivery')
  );

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Illegal status transition: % -> %', v_order.status, p_to_status
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.orders
  SET status = p_to_status
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'from_status', v_order.status,
    'to_status', p_to_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_order_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_order_status(uuid, text) TO authenticated;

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

  IF v_reason = '' OR char_length(v_reason) > 300 THEN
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
    OR (
      public.is_support()
      AND v_order.status NOT IN ('delivered', 'cancelled')
    )
    OR (
      public.is_merchant()
      AND v_order.merchant_id IS NOT NULL
      AND public.merchant_owns(v_order.merchant_id)
      AND v_order.status IN ('pending', 'confirmed')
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

REVOKE ALL ON FUNCTION public.cancel_order_and_release_stock(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_release_stock(uuid, text)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Promo preview + application RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_promo(
  p_code text,
  p_subtotal numeric,
  p_merchant_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code text := upper(btrim(COALESCE(p_code, '')));
  v_promo public.promos%ROWTYPE;
  v_discount numeric(10, 2) := 0;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter a promo code.');
  END IF;

  SELECT * INTO v_promo FROM public.promos WHERE code = v_code;

  IF NOT FOUND OR NOT v_promo.is_active THEN
    RETURN jsonb_build_object('ok', false, 'error', 'That promo code is not valid.');
  END IF;

  IF v_promo.starts_at IS NOT NULL AND v_promo.starts_at > v_now THEN
    RETURN jsonb_build_object('ok', false, 'error', 'That promo code is not active yet.');
  END IF;

  IF v_promo.ends_at IS NOT NULL AND v_promo.ends_at <= v_now THEN
    RETURN jsonb_build_object('ok', false, 'error', 'That promo code has expired.');
  END IF;

  IF v_promo.merchant_id IS NOT NULL
     AND v_promo.merchant_id IS DISTINCT FROM p_merchant_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'That promo code is not valid for these items.');
  END IF;

  IF v_promo.usage_limit IS NOT NULL AND v_promo.used_count >= v_promo.usage_limit THEN
    RETURN jsonb_build_object('ok', false, 'error', 'That promo code has reached its usage limit.');
  END IF;

  IF COALESCE(p_subtotal, 0) < v_promo.min_order_amount THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Add ৳' || round(v_promo.min_order_amount - COALESCE(p_subtotal, 0), 2)::text || ' more to use this code.'
    );
  END IF;

  IF v_promo.discount_type = 'percent' THEN
    v_discount := round(COALESCE(p_subtotal, 0) * v_promo.discount_value / 100, 2);
  ELSE
    v_discount := round(v_promo.discount_value, 2);
  END IF;

  IF v_promo.max_discount IS NOT NULL THEN
    v_discount := LEAST(v_discount, v_promo.max_discount);
  END IF;

  v_discount := LEAST(GREATEST(v_discount, 0), round(GREATEST(COALESCE(p_subtotal, 0), 0), 2));

  RETURN jsonb_build_object(
    'ok', true,
    'promo_id', v_promo.id,
    'code', v_promo.code,
    'discount', v_discount,
    'description', v_promo.description
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_promo(text, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_promo(text, numeric, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.apply_order_promo(
  p_order_id uuid,
  p_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(COALESCE(p_code, '')));
  v_order public.orders%ROWTYPE;
  v_promo public.promos%ROWTYPE;
  v_discount numeric(10, 2) := 0;
  v_total numeric(10, 2);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND customer_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'Promo codes can only be applied to pending orders'
      USING ERRCODE = '22023';
  END IF;

  IF v_order.promo_code IS NOT NULL THEN
    RAISE EXCEPTION 'A promo code is already applied to this order'
      USING ERRCODE = '22023';
  END IF;

  IF v_code = '' THEN
    RAISE EXCEPTION 'Promo code is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_promo
  FROM public.promos
  WHERE code = v_code
  FOR UPDATE;

  IF NOT FOUND OR NOT v_promo.is_active THEN
    RAISE EXCEPTION 'That promo code is not valid' USING ERRCODE = '22023';
  END IF;

  IF v_promo.starts_at IS NOT NULL AND v_promo.starts_at > now() THEN
    RAISE EXCEPTION 'That promo code is not active yet' USING ERRCODE = '22023';
  END IF;

  IF v_promo.ends_at IS NOT NULL AND v_promo.ends_at <= now() THEN
    RAISE EXCEPTION 'That promo code has expired' USING ERRCODE = '22023';
  END IF;

  IF v_promo.merchant_id IS NOT NULL
     AND v_promo.merchant_id IS DISTINCT FROM v_order.merchant_id THEN
    RAISE EXCEPTION 'That promo code is not valid for this order' USING ERRCODE = '22023';
  END IF;

  IF v_promo.usage_limit IS NOT NULL AND v_promo.used_count >= v_promo.usage_limit THEN
    RAISE EXCEPTION 'That promo code has reached its usage limit' USING ERRCODE = '22023';
  END IF;

  IF v_order.subtotal < v_promo.min_order_amount THEN
    RAISE EXCEPTION 'Order does not meet the promo minimum' USING ERRCODE = '22023';
  END IF;

  IF v_promo.discount_type = 'percent' THEN
    v_discount := round(v_order.subtotal * v_promo.discount_value / 100, 2);
  ELSE
    v_discount := round(v_promo.discount_value, 2);
  END IF;

  IF v_promo.max_discount IS NOT NULL THEN
    v_discount := LEAST(v_discount, v_promo.max_discount);
  END IF;

  v_discount := LEAST(GREATEST(v_discount, 0), v_order.subtotal);
  v_total := round(
    v_order.subtotal - v_discount + v_order.zone_base_fee + v_order.distance_surcharge,
    2
  );

  UPDATE public.promos
  SET used_count = used_count + 1
  WHERE id = v_promo.id;

  UPDATE public.orders
  SET promo_code = v_promo.code,
      discount_amount = v_discount,
      total_payable = v_total
  WHERE id = v_order.id;

  INSERT INTO public.promo_redemptions (promo_id, order_id, customer_id, discount_amount)
  VALUES (v_promo.id, v_order.id, v_uid, v_discount);

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'code', v_promo.code,
    'discount_amount', v_discount,
    'total_payable', v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_order_promo(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_order_promo(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Merchant operations RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merchant_update_store(
  p_store_name text,
  p_description text,
  p_phone text,
  p_address text,
  p_area text,
  p_logo_url text,
  p_cover_url text,
  p_opening_hours jsonb,
  p_prep_time_minutes integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_store public.merchants%ROWTYPE;
  v_slug text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_merchant() THEN
    RAISE EXCEPTION 'An active merchant profile is required' USING ERRCODE = '42501';
  END IF;

  IF char_length(btrim(COALESCE(p_store_name, ''))) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'Store name must be 2-120 characters' USING ERRCODE = '22023';
  END IF;

  IF p_description IS NOT NULL AND char_length(p_description) > 1200 THEN
    RAISE EXCEPTION 'Store description must be 1200 characters or fewer'
      USING ERRCODE = '22023';
  END IF;

  IF p_phone IS NOT NULL AND char_length(p_phone) > 30 THEN
    RAISE EXCEPTION 'Store phone is too long' USING ERRCODE = '22023';
  END IF;

  IF p_address IS NOT NULL AND char_length(p_address) > 300 THEN
    RAISE EXCEPTION 'Pickup address must be 300 characters or fewer'
      USING ERRCODE = '22023';
  END IF;

  IF p_area IS NOT NULL AND char_length(p_area) > 120 THEN
    RAISE EXCEPTION 'Store area must be 120 characters or fewer'
      USING ERRCODE = '22023';
  END IF;

  IF (p_logo_url IS NOT NULL AND (
        char_length(p_logo_url) > 1000
        OR btrim(p_logo_url) !~* '^https?://'
      ))
     OR (p_cover_url IS NOT NULL AND (
        char_length(p_cover_url) > 1000
        OR btrim(p_cover_url) !~* '^https?://'
      )) THEN
    RAISE EXCEPTION 'Store image URLs must start with http or https'
      USING ERRCODE = '22023';
  END IF;

  IF p_prep_time_minutes IS NULL OR p_prep_time_minutes NOT BETWEEN 0 AND 240 THEN
    RAISE EXCEPTION 'Preparation time must be between 0 and 240 minutes' USING ERRCODE = '22023';
  END IF;

  IF p_opening_hours IS NOT NULL AND jsonb_typeof(p_opening_hours) <> 'object' THEN
    RAISE EXCEPTION 'Opening hours must be a JSON object' USING ERRCODE = '22023';
  END IF;

  IF p_opening_hours IS NOT NULL AND (
       (p_opening_hours ? 'open' AND p_opening_hours ->> 'open' IS NOT NULL
        AND p_opening_hours ->> 'open' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
       OR (p_opening_hours ? 'close' AND p_opening_hours ->> 'close' IS NOT NULL
        AND p_opening_hours ->> 'close' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
       OR (p_opening_hours ? 'days' AND p_opening_hours ->> 'days' IS NOT NULL
        AND char_length(p_opening_hours ->> 'days') > 120)
     ) THEN
    RAISE EXCEPTION 'Opening hours format is invalid' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_store FROM public.merchants WHERE owner_id = v_uid FOR UPDATE;

  IF FOUND THEN
    IF v_store.is_suspended THEN
      RAISE EXCEPTION 'This store is suspended. Contact admin support.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.merchants
    SET store_name = btrim(p_store_name),
        description = NULLIF(btrim(COALESCE(p_description, '')), ''),
        phone = NULLIF(btrim(COALESCE(p_phone, '')), ''),
        address = NULLIF(btrim(COALESCE(p_address, '')), ''),
        area = NULLIF(btrim(COALESCE(p_area, '')), ''),
        logo_url = NULLIF(btrim(COALESCE(p_logo_url, '')), ''),
        cover_url = NULLIF(btrim(COALESCE(p_cover_url, '')), ''),
        opening_hours = COALESCE(p_opening_hours, '{}'::jsonb),
        prep_time_minutes = p_prep_time_minutes
    WHERE id = v_store.id
    RETURNING * INTO v_store;
  ELSE
    v_slug := lower(regexp_replace(btrim(p_store_name), '[^a-zA-Z0-9]+', '-', 'g'));
    v_slug := trim(both '-' from v_slug);
    IF v_slug = '' THEN
      v_slug := 'store';
    END IF;
    v_slug := substr(v_slug, 1, 60) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

    INSERT INTO public.merchants (
      owner_id, store_name, slug, description, phone, address, area,
      logo_url, cover_url, opening_hours, prep_time_minutes
    )
    VALUES (
      v_uid,
      btrim(p_store_name),
      v_slug,
      NULLIF(btrim(COALESCE(p_description, '')), ''),
      NULLIF(btrim(COALESCE(p_phone, '')), ''),
      NULLIF(btrim(COALESCE(p_address, '')), ''),
      NULLIF(btrim(COALESCE(p_area, '')), ''),
      NULLIF(btrim(COALESCE(p_logo_url, '')), ''),
      NULLIF(btrim(COALESCE(p_cover_url, '')), ''),
      COALESCE(p_opening_hours, '{}'::jsonb),
      p_prep_time_minutes
    )
    RETURNING * INTO v_store;
  END IF;

  RETURN jsonb_build_object('id', v_store.id, 'store_name', v_store.store_name, 'stored', true);
END;
$$;

REVOKE ALL ON FUNCTION public.merchant_update_store(text, text, text, text, text, text, text, jsonb, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merchant_update_store(text, text, text, text, text, text, text, jsonb, integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.merchant_accept_order(
  p_order_id uuid,
  p_prep_minutes integer,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_merchant public.merchants%ROWTYPE;
BEGIN
  IF NOT public.is_merchant() THEN
    RAISE EXCEPTION 'An active merchant profile is required' USING ERRCODE = '42501';
  END IF;

  IF p_prep_minutes IS NULL OR p_prep_minutes NOT BETWEEN 0 AND 240 THEN
    RAISE EXCEPTION 'Preparation time must be between 0 and 240 minutes' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF NOT FOUND OR v_order.merchant_id IS NULL OR NOT public.merchant_owns(v_order.merchant_id) THEN
    RAISE EXCEPTION 'Order not found for your store' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_merchant FROM public.merchants WHERE id = v_order.merchant_id;

  IF NOT v_merchant.is_active OR v_merchant.is_suspended THEN
    RAISE EXCEPTION 'Your store is not active' USING ERRCODE = '42501';
  END IF;

  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending orders can be accepted' USING ERRCODE = '23514';
  END IF;

  UPDATE public.orders
  SET status = 'confirmed',
      accepted_at = now(),
      merchant_prep_minutes = p_prep_minutes,
      merchant_note = NULLIF(btrim(COALESCE(p_note, '')), '')
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'status', 'confirmed',
    'prep_minutes', p_prep_minutes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.merchant_accept_order(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merchant_accept_order(uuid, integer, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. Support operations RPCs (bounded, audited via table triggers)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.support_reassign_order(
  p_order_id uuid,
  p_rider_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_rider public.profiles%ROWTYPE;
BEGIN
  IF NOT (public.is_support() OR public.is_admin()) THEN
    RAISE EXCEPTION 'Support access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.status IN ('delivered', 'cancelled') THEN
    RAISE EXCEPTION 'Completed or cancelled orders cannot be reassigned' USING ERRCODE = '23514';
  END IF;

  IF v_order.trip_id IS NOT NULL THEN
    RAISE EXCEPTION 'This order belongs to a delivery trip. Resolve it on Trip dispatch.' USING ERRCODE = '23514';
  END IF;

  IF p_rider_id IS NOT NULL THEN
    SELECT * INTO v_rider FROM public.profiles WHERE id = p_rider_id;

    IF NOT FOUND OR v_rider.role <> 'rider' OR NOT v_rider.is_active THEN
      RAISE EXCEPTION 'Choose an active rider' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.orders
  SET rider_id = p_rider_id
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'rider_id', p_rider_id,
    'status', v_order.status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.support_reassign_order(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_reassign_order(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.support_resolve_return(
  p_return_id uuid,
  p_decision text,
  p_note text,
  p_refund_amount numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_return public.returns_refunds%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_amount numeric(10, 2);
  v_status text;
  v_note text := btrim(COALESCE(p_note, ''));
BEGIN
  IF NOT (public.is_support() OR public.is_admin()) THEN
    RAISE EXCEPTION 'Support access required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approve', 'reject', 'refund') THEN
    RAISE EXCEPTION 'Invalid return decision' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_note) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'Add a decision note between 3 and 500 characters' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_return FROM public.returns_refunds WHERE id = p_return_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return request not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_return.order_id;

  IF p_decision = 'approve' THEN
    IF v_return.status <> 'requested' THEN
      RAISE EXCEPTION 'Only requested returns can be approved' USING ERRCODE = '23514';
    END IF;
    v_amount := round(COALESCE(p_refund_amount, 0), 2);
    IF v_amount < 0 OR v_amount > v_order.total_payable THEN
      RAISE EXCEPTION 'Refund must be between ৳0 and the order total' USING ERRCODE = '22023';
    END IF;
    v_status := 'approved';
  ELSIF p_decision = 'reject' THEN
    IF v_return.status <> 'requested' THEN
      RAISE EXCEPTION 'Only requested returns can be rejected' USING ERRCODE = '23514';
    END IF;
    v_amount := 0;
    v_status := 'rejected';
  ELSE
    IF v_return.status NOT IN ('requested', 'approved') THEN
      RAISE EXCEPTION 'Only requested or approved returns can be refunded' USING ERRCODE = '23514';
    END IF;
    v_amount := round(COALESCE(p_refund_amount, NULLIF(v_return.refund_amount, 0), 0), 2);
    IF v_amount <= 0 OR v_amount > v_order.total_payable THEN
      RAISE EXCEPTION 'Refund must be greater than ৳0 and no more than the order total' USING ERRCODE = '22023';
    END IF;
    v_status := 'refunded';
  END IF;

  UPDATE public.returns_refunds
  SET status = v_status,
      refund_amount = v_amount,
      admin_decision_note = v_note
  WHERE id = p_return_id;

  RETURN jsonb_build_object(
    'return_id', p_return_id,
    'order_id', v_return.order_id,
    'status', v_status,
    'refund_amount', v_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.support_resolve_return(uuid, text, text, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_resolve_return(uuid, text, text, numeric)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.support_grant_credit(
  p_customer_id uuid,
  p_order_id uuid,
  p_amount numeric,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amount numeric(10, 2) := round(COALESCE(p_amount, 0), 2);
  v_reason text := btrim(COALESCE(p_reason, ''));
  v_credit_id uuid;
BEGIN
  IF NOT (public.is_support() OR public.is_admin()) THEN
    RAISE EXCEPTION 'Support access required' USING ERRCODE = '42501';
  END IF;

  IF v_amount <= 0 OR v_amount > 2000 THEN
    RAISE EXCEPTION 'Credit must be greater than ৳0 and at most ৳2,000' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_reason) NOT BETWEEN 3 AND 300 THEN
    RAISE EXCEPTION 'Add a credit reason between 3 and 300 characters' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_customer_id
      AND is_active
      AND role = 'customer'
  ) THEN
    RAISE EXCEPTION 'Customer not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_order_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.orders WHERE id = p_order_id AND customer_id = p_customer_id
  ) THEN
    RAISE EXCEPTION 'That order does not belong to this customer' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.store_credits (customer_id, order_id, amount, reason, created_by)
  VALUES (p_customer_id, p_order_id, v_amount, v_reason, v_uid)
  RETURNING id INTO v_credit_id;

  RETURN jsonb_build_object(
    'credit_id', v_credit_id,
    'customer_id', p_customer_id,
    'amount', v_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.support_grant_credit(uuid, uuid, numeric, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_grant_credit(uuid, uuid, numeric, text)
  TO authenticated;

-- Slug uniqueness check across all products for merchant catalog writes.
-- RLS restricts merchants to their own rows, so this SECURITY DEFINER helper
-- prevents choosing a slug already owned by platform or another merchant.
CREATE OR REPLACE FUNCTION public.product_slug_taken(
  p_slug text,
  p_ignore uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.products
    WHERE slug = p_slug
      AND (p_ignore IS NULL OR id <> p_ignore)
  );
$$;

REVOKE ALL ON FUNCTION public.product_slug_taken(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.product_slug_taken(text, uuid) TO authenticated;

-- Notify active support + admin staff about a customer ticket event. Runs
-- SECURITY DEFINER so the customer's profiles RLS (own row only) cannot hide
-- staff recipients; only the ticket owner can trigger it.
CREATE OR REPLACE FUNCTION public.notify_support_staff(
  p_ticket_id uuid,
  p_title text,
  p_body text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text := btrim(COALESCE(p_title, ''));
  v_body text := btrim(COALESCE(p_body, ''));
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.support_tickets
    WHERE id = p_ticket_id AND customer_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Ticket not found' USING ERRCODE = 'P0002';
  END IF;

  IF char_length(v_title) NOT BETWEEN 3 AND 120
     OR char_length(v_body) > 500 THEN
    RAISE EXCEPTION 'Notification text is invalid' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.notifications (user_id, type, title, body, ticket_id)
  SELECT p.id, 'support_new', v_title, v_body, p_ticket_id
  FROM public.profiles AS p
  WHERE p.role IN ('admin', 'support')
    AND p.is_active;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_support_staff(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_support_staff(uuid, text, text)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 11. Admin role assignment with self / last-admin / active-delivery guards
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  p_user_id uuid,
  p_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target public.profiles%ROWTYPE;
  v_other_admins integer;
  v_active_orders integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_role NOT IN ('customer', 'admin', 'rider', 'merchant', 'support') THEN
    RAISE EXCEPTION 'Choose a valid role' USING ERRCODE = '22023';
  END IF;

  IF p_user_id = v_uid THEN
    RAISE EXCEPTION 'You cannot change your own role' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.role = p_role THEN
    RETURN jsonb_build_object('user_id', p_user_id, 'role', p_role, 'changed', false);
  END IF;

  IF v_target.role = 'admin' AND v_target.is_active THEN
    SELECT count(*) INTO v_other_admins
    FROM public.profiles
    WHERE role = 'admin' AND is_active AND id <> p_user_id;

    IF v_other_admins = 0 THEN
      RAISE EXCEPTION 'At least one active admin must remain' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF v_target.role = 'rider' AND p_role <> 'rider' THEN
    SELECT count(*) INTO v_active_orders
    FROM public.orders
    WHERE rider_id = p_user_id
      AND status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery');

    IF v_active_orders > 0 THEN
      RAISE EXCEPTION 'Reassign or close this rider''s active deliveries first' USING ERRCODE = '23514';
    END IF;
  END IF;

  UPDATE public.profiles
  SET role = p_role
  WHERE id = p_user_id;

  IF v_target.role = 'merchant' AND p_role <> 'merchant' THEN
    UPDATE public.merchants SET is_active = false WHERE owner_id = p_user_id;
  END IF;

  RETURN jsonb_build_object('user_id', p_user_id, 'role', p_role, 'changed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 12. Product view with merchant ownership (columns appended for compatibility)
-- ---------------------------------------------------------------------------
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
  CASE
    WHEN GREATEST(COALESCE(SUM(s.stock_qty - s.reserved_qty), 0), 0) <= 0 THEN 'out_of_stock'
    ELSE 'published'
  END AS status,
  p.low_stock_threshold,
  p.created_at,
  GREATEST(COALESCE(SUM(s.stock_qty - s.reserved_qty), 0), 0)::integer AS available_stock,
  p.merchant_id
FROM public.products AS p
LEFT JOIN public.categories AS c ON c.id = p.category_id
LEFT JOIN public.inventory_sources AS s ON s.product_id = p.id
WHERE p.status IN ('published', 'out_of_stock')
  AND (
    p.merchant_id IS NULL
    OR EXISTS (
      SELECT 1 FROM public.merchants AS m
      WHERE m.id = p.merchant_id
        AND m.is_active
        AND NOT m.is_suspended
    )
  )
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
  p.low_stock_threshold,
  p.created_at,
  p.merchant_id;

GRANT SELECT ON public.public_products_view TO anon, authenticated;
