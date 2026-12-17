-- ============================================================================
-- 056_deliveryhobe_security.sql
--
-- DeliveryHobe Phase 6A security boundary:
--   * Row Level Security on every dh_* table.
--   * SECURITY DEFINER RPCs for claiming, proof capture and status changes.
--   * Private storage buckets and policies for proof photos and rider KYC.
--   * Explicit grants/revokes for anon and authenticated roles.
--
-- Additive and idempotent; run after 055_deliveryhobe_finance_feedback.sql.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. RLS helper functions (SECURITY DEFINER avoids policy recursion)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dh_can_view_order(
  p_order_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.dh_orders o
    WHERE o.id = p_order_id
      AND (
        o.customer_id = p_user_id
        OR o.rider_id = p_user_id
        OR public.is_admin()
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.dh_customer_owns_order(
  p_order_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.dh_orders o
    WHERE o.id = p_order_id
      AND o.customer_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.dh_is_assigned_rider(
  p_order_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.dh_orders o
    WHERE o.id = p_order_id
      AND o.rider_id = p_user_id
      AND public.dh_is_approved_rider(p_user_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Row Level Security policies
-- ---------------------------------------------------------------------------
ALTER TABLE public.dh_pricing_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_service_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_rider_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_rider_duty ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_fee_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_order_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_order_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_cod_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_rider_earnings_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dh_feedback ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- pricing --
DROP POLICY IF EXISTS dh_pricing_config_select ON public.dh_pricing_config;
CREATE POLICY dh_pricing_config_select ON public.dh_pricing_config
  FOR SELECT TO authenticated
  USING (is_active OR public.is_admin());

DROP POLICY IF EXISTS dh_pricing_config_admin_all ON public.dh_pricing_config;
CREATE POLICY dh_pricing_config_admin_all ON public.dh_pricing_config
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- --------------------------------------------------------- service areas --
DROP POLICY IF EXISTS dh_service_areas_select ON public.dh_service_areas;
CREATE POLICY dh_service_areas_select ON public.dh_service_areas
  FOR SELECT TO authenticated
  USING (is_active OR public.is_admin());

DROP POLICY IF EXISTS dh_service_areas_admin_all ON public.dh_service_areas;
CREATE POLICY dh_service_areas_admin_all ON public.dh_service_areas
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------ customer profile --
DROP POLICY IF EXISTS dh_customer_profiles_select_own ON public.dh_customer_profiles;
CREATE POLICY dh_customer_profiles_select_own ON public.dh_customer_profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS dh_customer_profiles_insert_own ON public.dh_customer_profiles;
CREATE POLICY dh_customer_profiles_insert_own ON public.dh_customer_profiles
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.dh_has_role('customer'));

DROP POLICY IF EXISTS dh_customer_profiles_update_own ON public.dh_customer_profiles;
CREATE POLICY dh_customer_profiles_update_own ON public.dh_customer_profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS dh_customer_profiles_admin_all ON public.dh_customer_profiles;
CREATE POLICY dh_customer_profiles_admin_all ON public.dh_customer_profiles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------ customer address --
DROP POLICY IF EXISTS dh_customer_addresses_select_own ON public.dh_customer_addresses;
CREATE POLICY dh_customer_addresses_select_own ON public.dh_customer_addresses
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS dh_customer_addresses_insert_own ON public.dh_customer_addresses;
CREATE POLICY dh_customer_addresses_insert_own ON public.dh_customer_addresses
  FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid() AND public.dh_has_role('customer'));

DROP POLICY IF EXISTS dh_customer_addresses_update_own ON public.dh_customer_addresses;
CREATE POLICY dh_customer_addresses_update_own ON public.dh_customer_addresses
  FOR UPDATE TO authenticated
  USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

DROP POLICY IF EXISTS dh_customer_addresses_delete_own ON public.dh_customer_addresses;
CREATE POLICY dh_customer_addresses_delete_own ON public.dh_customer_addresses
  FOR DELETE TO authenticated
  USING (customer_id = auth.uid());

DROP POLICY IF EXISTS dh_customer_addresses_admin_all ON public.dh_customer_addresses;
CREATE POLICY dh_customer_addresses_admin_all ON public.dh_customer_addresses
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- --------------------------------------------------------- rider profile --
DROP POLICY IF EXISTS dh_rider_profiles_select_own ON public.dh_rider_profiles;
CREATE POLICY dh_rider_profiles_select_own ON public.dh_rider_profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS dh_rider_profiles_insert_own ON public.dh_rider_profiles;
CREATE POLICY dh_rider_profiles_insert_own ON public.dh_rider_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND approval_status = 'pending'
    AND approved_at IS NULL
    AND approved_by IS NULL
    AND max_cod_limit = 5000
  );

DROP POLICY IF EXISTS dh_rider_profiles_update_own ON public.dh_rider_profiles;
CREATE POLICY dh_rider_profiles_update_own ON public.dh_rider_profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS dh_rider_profiles_admin_all ON public.dh_rider_profiles;
CREATE POLICY dh_rider_profiles_admin_all ON public.dh_rider_profiles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------------ rider duty --
DROP POLICY IF EXISTS dh_rider_duty_select_own ON public.dh_rider_duty;
CREATE POLICY dh_rider_duty_select_own ON public.dh_rider_duty
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS dh_rider_duty_insert_own ON public.dh_rider_duty;
CREATE POLICY dh_rider_duty_insert_own ON public.dh_rider_duty
  FOR INSERT TO authenticated
  WITH CHECK (rider_id = auth.uid() AND public.dh_is_approved_rider());

DROP POLICY IF EXISTS dh_rider_duty_update_own ON public.dh_rider_duty;
CREATE POLICY dh_rider_duty_update_own ON public.dh_rider_duty
  FOR UPDATE TO authenticated
  USING (rider_id = auth.uid())
  WITH CHECK (rider_id = auth.uid() AND public.dh_is_approved_rider());

DROP POLICY IF EXISTS dh_rider_duty_admin_all ON public.dh_rider_duty;
CREATE POLICY dh_rider_duty_admin_all ON public.dh_rider_duty
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------------- fee quotes --
DROP POLICY IF EXISTS dh_fee_quotes_select_own ON public.dh_fee_quotes;
CREATE POLICY dh_fee_quotes_select_own ON public.dh_fee_quotes
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS dh_fee_quotes_insert_own ON public.dh_fee_quotes;
CREATE POLICY dh_fee_quotes_insert_own ON public.dh_fee_quotes
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND status = 'active'
    AND public.dh_has_role('customer')
  );

DROP POLICY IF EXISTS dh_fee_quotes_admin_all ON public.dh_fee_quotes;
CREATE POLICY dh_fee_quotes_admin_all ON public.dh_fee_quotes
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------- orders --
DROP POLICY IF EXISTS dh_orders_select_own ON public.dh_orders;
CREATE POLICY dh_orders_select_own ON public.dh_orders
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR rider_id = auth.uid()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS dh_orders_insert_own ON public.dh_orders;
CREATE POLICY dh_orders_insert_own ON public.dh_orders
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND status = 'pending'
    AND rider_id IS NULL
    AND public.dh_has_role('customer')
  );

DROP POLICY IF EXISTS dh_orders_admin_all ON public.dh_orders;
CREATE POLICY dh_orders_admin_all ON public.dh_orders
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- --------------------------------------------------------- status history --
DROP POLICY IF EXISTS dh_order_status_history_select ON public.dh_order_status_history;
CREATE POLICY dh_order_status_history_select ON public.dh_order_status_history
  FOR SELECT TO authenticated
  USING (public.dh_can_view_order(order_id));

DROP POLICY IF EXISTS dh_order_status_history_admin_all ON public.dh_order_status_history;
CREATE POLICY dh_order_status_history_admin_all ON public.dh_order_status_history
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------------- assignments --
DROP POLICY IF EXISTS dh_order_assignments_select ON public.dh_order_assignments;
CREATE POLICY dh_order_assignments_select ON public.dh_order_assignments
  FOR SELECT TO authenticated
  USING (public.dh_can_view_order(order_id));

DROP POLICY IF EXISTS dh_order_assignments_admin_all ON public.dh_order_assignments;
CREATE POLICY dh_order_assignments_admin_all ON public.dh_order_assignments
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------ proofs --
DROP POLICY IF EXISTS dh_order_proofs_select ON public.dh_order_proofs;
CREATE POLICY dh_order_proofs_select ON public.dh_order_proofs
  FOR SELECT TO authenticated
  USING (public.dh_can_view_order(order_id));

DROP POLICY IF EXISTS dh_order_proofs_admin_all ON public.dh_order_proofs;
CREATE POLICY dh_order_proofs_admin_all ON public.dh_order_proofs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -------------------------------------------------------------------- COD --
DROP POLICY IF EXISTS dh_cod_collections_select ON public.dh_cod_collections;
CREATE POLICY dh_cod_collections_select ON public.dh_cod_collections
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR public.dh_can_view_order(order_id));

DROP POLICY IF EXISTS dh_cod_collections_admin_all ON public.dh_cod_collections;
CREATE POLICY dh_cod_collections_admin_all ON public.dh_cod_collections
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- --------------------------------------------------------- earnings ledger --
DROP POLICY IF EXISTS dh_rider_earnings_select_own ON public.dh_rider_earnings_ledger;
CREATE POLICY dh_rider_earnings_select_own ON public.dh_rider_earnings_ledger
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS dh_rider_earnings_admin_all ON public.dh_rider_earnings_ledger;
CREATE POLICY dh_rider_earnings_admin_all ON public.dh_rider_earnings_ledger
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -------------------------------------------------------------- complaints --
DROP POLICY IF EXISTS dh_complaints_select_own ON public.dh_complaints;
CREATE POLICY dh_complaints_select_own ON public.dh_complaints
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS dh_complaints_insert_own ON public.dh_complaints;
CREATE POLICY dh_complaints_insert_own ON public.dh_complaints
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND status = 'open'
    AND resolved_at IS NULL
    AND resolved_by IS NULL
    AND (order_id IS NULL OR public.dh_customer_owns_order(order_id))
  );

DROP POLICY IF EXISTS dh_complaints_admin_all ON public.dh_complaints;
CREATE POLICY dh_complaints_admin_all ON public.dh_complaints
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------- feedback --
DROP POLICY IF EXISTS dh_feedback_select_own ON public.dh_feedback;
CREATE POLICY dh_feedback_select_own ON public.dh_feedback
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR rider_id = auth.uid()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS dh_feedback_insert_own ON public.dh_feedback;
CREATE POLICY dh_feedback_insert_own ON public.dh_feedback
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND public.dh_customer_owns_order(order_id)
  );

DROP POLICY IF EXISTS dh_feedback_admin_all ON public.dh_feedback;
CREATE POLICY dh_feedback_admin_all ON public.dh_feedback
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. Safe state-transition and duty RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dh_refresh_rider_duty_after_order(p_rider_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.dh_orders
    WHERE rider_id = p_rider_id
      AND status IN ('accepted', 'picked_up')
  ) THEN
    UPDATE public.dh_rider_duty
    SET status = 'online', is_available = true
    WHERE rider_id = p_rider_id AND status = 'on_delivery';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_list_available_orders()
RETURNS TABLE (
  id uuid,
  order_code text,
  service_area_id uuid,
  package_description text,
  package_category text,
  delivery_fee numeric,
  cod_amount numeric,
  rider_earning numeric,
  distance_km numeric,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rider public.dh_rider_profiles%ROWTYPE;
  v_duty public.dh_rider_duty%ROWTYPE;
  v_pending_cod numeric;
BEGIN
  IF v_uid IS NULL OR NOT public.dh_is_approved_rider(v_uid) THEN
    RAISE EXCEPTION 'DH_RIDER_NOT_ELIGIBLE: approved rider required'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_rider FROM public.dh_rider_profiles WHERE user_id = v_uid;
  SELECT * INTO v_duty FROM public.dh_rider_duty WHERE rider_id = v_uid;
  IF NOT FOUND OR v_duty.status <> 'online' OR NOT v_duty.is_available THEN
    RAISE EXCEPTION 'DH_RIDER_OFFLINE: rider must be online and available'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(SUM(collected_amount - deposited_amount), 0)
  INTO v_pending_cod
  FROM public.dh_cod_collections
  WHERE rider_id = v_uid
    AND status IN ('pending_deposit', 'disputed');

  RETURN QUERY
  SELECT
    o.id,
    o.order_code,
    o.service_area_id,
    o.package_description,
    o.package_category,
    o.delivery_fee,
    o.cod_amount,
    o.rider_earning,
    fq.distance_km,
    o.created_at
  FROM public.dh_orders o
  JOIN public.dh_fee_quotes fq ON fq.id = o.fee_quote_id
  WHERE o.status = 'pending'
    AND o.rider_id IS NULL
    AND (o.service_area_id IS NULL OR o.service_area_id = v_rider.service_area_id)
    AND o.cod_amount <= (v_rider.max_cod_limit - v_pending_cod)
  ORDER BY o.created_at ASC
  LIMIT 50;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_set_rider_duty(
  p_status text,
  p_service_area_id uuid DEFAULT NULL,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL
)
RETURNS public.dh_rider_duty
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rider public.dh_rider_profiles%ROWTYPE;
  v_area uuid;
  v_row public.dh_rider_duty%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.dh_is_approved_rider(v_uid) THEN
    RAISE EXCEPTION 'DH_RIDER_NOT_APPROVED: approved rider required'
      USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('offline', 'online') THEN
    RAISE EXCEPTION 'DH_INVALID_ORDER_STATUS: duty status must be offline or online'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.dh_orders
    WHERE rider_id = v_uid AND status IN ('accepted', 'picked_up')
  ) THEN
    RAISE EXCEPTION 'DH_RIDER_ALREADY_ON_ORDER: finish the active delivery first'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_rider FROM public.dh_rider_profiles WHERE user_id = v_uid;
  v_area := COALESCE(p_service_area_id, v_rider.service_area_id);
  IF p_status = 'online' AND v_area IS NULL THEN
    RAISE EXCEPTION 'DH_RIDER_AREA_MISMATCH: a service area is required to go online'
      USING ERRCODE = '22023';
  END IF;
  IF p_service_area_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.dh_service_areas WHERE id = p_service_area_id AND is_active) THEN
    RAISE EXCEPTION 'DH_RIDER_AREA_MISMATCH: service area is not active'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.dh_rider_duty (
    rider_id, status, is_available, current_service_area_id,
    last_lat, last_lng, last_heartbeat_at
  )
  VALUES (
    v_uid, p_status, (p_status = 'online'), v_area,
    p_lat, p_lng, now()
  )
  ON CONFLICT (rider_id) DO UPDATE
  SET status = EXCLUDED.status,
      is_available = EXCLUDED.is_available,
      current_service_area_id = COALESCE(EXCLUDED.current_service_area_id, public.dh_rider_duty.current_service_area_id),
      last_lat = COALESCE(EXCLUDED.last_lat, public.dh_rider_duty.last_lat),
      last_lng = COALESCE(EXCLUDED.last_lng, public.dh_rider_duty.last_lng),
      last_heartbeat_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_claim_order(p_order_id uuid)
RETURNS public.dh_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.dh_orders%ROWTYPE;
  v_rider public.dh_rider_profiles%ROWTYPE;
  v_duty public.dh_rider_duty%ROWTYPE;
  v_pending_cod numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'DH_UNAUTHENTICATED: login required'
      USING ERRCODE = '42501';
  END IF;
  IF NOT public.dh_is_approved_rider(v_uid) THEN
    RAISE EXCEPTION 'DH_RIDER_NOT_APPROVED: approved rider required'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_rider FROM public.dh_rider_profiles WHERE user_id = v_uid;
  SELECT * INTO v_duty FROM public.dh_rider_duty WHERE rider_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_duty.status <> 'online' OR NOT v_duty.is_available THEN
    RAISE EXCEPTION 'DH_RIDER_OFFLINE: rider must be online and available'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.dh_orders
    WHERE rider_id = v_uid AND status IN ('accepted', 'picked_up')
  ) THEN
    RAISE EXCEPTION 'DH_RIDER_ALREADY_ON_ORDER: finish the active delivery first'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.dh_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_order.status <> 'pending' OR v_order.rider_id IS NOT NULL THEN
    RAISE EXCEPTION 'DH_ORDER_NOT_CLAIMABLE: order is not pending and unassigned'
      USING ERRCODE = '42501';
  END IF;
  IF v_order.service_area_id IS NOT NULL
     AND (v_rider.service_area_id IS NULL OR v_rider.service_area_id <> v_order.service_area_id) THEN
    RAISE EXCEPTION 'DH_RIDER_AREA_MISMATCH: order is outside the rider service area'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(SUM(collected_amount - deposited_amount), 0)
  INTO v_pending_cod
  FROM public.dh_cod_collections
  WHERE rider_id = v_uid
    AND status IN ('pending_deposit', 'disputed');
  IF v_order.cod_amount > (v_rider.max_cod_limit - v_pending_cod) THEN
    RAISE EXCEPTION 'DH_RIDER_COD_LIMIT_EXCEEDED: order exceeds remaining COD capacity'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.dh_orders
  SET rider_id = v_uid,
      status = 'accepted',
      accepted_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.dh_order_assignments (
    order_id, rider_id, assignment_method, assigned_by, status
  ) VALUES (p_order_id, v_uid, 'claim', v_uid, 'active');

  INSERT INTO public.dh_order_status_history (
    order_id, from_status, to_status, changed_by, actor_role
  ) VALUES (p_order_id, 'pending', 'accepted', v_uid, 'rider');

  UPDATE public.dh_rider_duty
  SET status = 'on_delivery', is_available = false
  WHERE rider_id = v_uid;

  RETURN v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_admin_assign_order(p_order_id uuid, p_rider_id uuid)
RETURNS public.dh_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.dh_orders%ROWTYPE;
  v_rider public.dh_rider_profiles%ROWTYPE;
  v_pending_cod numeric;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'DH_FORBIDDEN: admin required' USING ERRCODE = '42501';
  END IF;
  IF NOT public.dh_is_approved_rider(p_rider_id) THEN
    RAISE EXCEPTION 'DH_RIDER_NOT_APPROVED: approved rider required'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_rider FROM public.dh_rider_profiles WHERE user_id = p_rider_id;
  SELECT * INTO v_order FROM public.dh_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_order.status <> 'pending' OR v_order.rider_id IS NOT NULL THEN
    RAISE EXCEPTION 'DH_ORDER_NOT_CLAIMABLE: order is not pending and unassigned'
      USING ERRCODE = '42501';
  END IF;
  IF v_order.service_area_id IS NOT NULL
     AND (v_rider.service_area_id IS NULL OR v_rider.service_area_id <> v_order.service_area_id) THEN
    RAISE EXCEPTION 'DH_RIDER_AREA_MISMATCH: order is outside the rider service area'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.dh_orders
    WHERE rider_id = p_rider_id AND status IN ('accepted', 'picked_up')
  ) THEN
    RAISE EXCEPTION 'DH_RIDER_ALREADY_ON_ORDER: rider already has an active delivery'
      USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(SUM(collected_amount - deposited_amount), 0)
  INTO v_pending_cod
  FROM public.dh_cod_collections
  WHERE rider_id = p_rider_id
    AND status IN ('pending_deposit', 'disputed');
  IF v_order.cod_amount > (v_rider.max_cod_limit - v_pending_cod) THEN
    RAISE EXCEPTION 'DH_RIDER_COD_LIMIT_EXCEEDED: order exceeds remaining COD capacity'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.dh_orders
  SET rider_id = p_rider_id,
      status = 'accepted',
      accepted_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.dh_order_assignments (
    order_id, rider_id, assignment_method, assigned_by, status
  ) VALUES (p_order_id, p_rider_id, 'admin_assign', v_uid, 'active');

  INSERT INTO public.dh_order_status_history (
    order_id, from_status, to_status, changed_by, actor_role
  ) VALUES (p_order_id, 'pending', 'accepted', v_uid, 'admin');

  UPDATE public.dh_rider_duty
  SET status = 'on_delivery', is_available = false
  WHERE rider_id = p_rider_id;

  RETURN v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_record_proof(
  p_order_id uuid,
  p_proof_type text,
  p_photo_path text DEFAULT NULL,
  p_signature_path text DEFAULT NULL,
  p_otp_verified boolean DEFAULT false,
  p_note text DEFAULT NULL
)
RETURNS public.dh_order_proofs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.dh_orders%ROWTYPE;
  v_proof public.dh_order_proofs%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.dh_is_approved_rider(v_uid) THEN
    RAISE EXCEPTION 'DH_RIDER_NOT_APPROVED: approved rider required'
      USING ERRCODE = '42501';
  END IF;
  IF p_proof_type NOT IN ('pickup', 'delivery') THEN
    RAISE EXCEPTION 'Invalid proof type' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(p_photo_path, '') = ''
     AND COALESCE(p_signature_path, '') = ''
     AND p_otp_verified IS NOT TRUE THEN
    RAISE EXCEPTION 'DH_PROOF_REQUIRED: photo, signature or verified OTP is required'
      USING ERRCODE = '23514';
  END IF;

  SELECT * INTO v_order FROM public.dh_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_order.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'DH_ORDER_NOT_ASSIGNED_TO_RIDER: only the assigned rider can add proof'
      USING ERRCODE = '42501';
  END IF;
  IF p_proof_type = 'pickup' AND v_order.status <> 'accepted' THEN
    RAISE EXCEPTION 'DH_INVALID_ORDER_TRANSITION: pickup proof requires accepted order'
      USING ERRCODE = '42501';
  END IF;
  IF p_proof_type = 'delivery' AND v_order.status <> 'picked_up' THEN
    RAISE EXCEPTION 'DH_INVALID_ORDER_TRANSITION: delivery proof requires picked-up order'
      USING ERRCODE = '42501';
  END IF;
  IF p_proof_type = 'pickup'
     AND EXISTS (SELECT 1 FROM public.dh_order_proofs WHERE order_id = p_order_id AND proof_type = 'pickup') THEN
    RAISE EXCEPTION 'Pickup proof already recorded' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.dh_order_proofs (
    order_id, rider_id, proof_type, photo_path, signature_path,
    otp_verified, note
  ) VALUES (
    p_order_id, v_uid, p_proof_type, p_photo_path, p_signature_path,
    p_otp_verified, p_note
  )
  RETURNING * INTO v_proof;

  RETURN v_proof;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_transition_order(
  p_order_id uuid,
  p_target_status text,
  p_reason text DEFAULT NULL
)
RETURNS public.dh_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.dh_orders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_admin boolean := false;
  v_is_customer boolean := false;
  v_is_assigned_rider boolean := false;
  v_rider_id uuid;
  v_old_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'DH_UNAUTHENTICATED: login required'
      USING ERRCODE = '42501';
  END IF;
  IF p_target_status NOT IN ('accepted', 'picked_up', 'delivered', 'cancelled') THEN
    RAISE EXCEPTION 'DH_INVALID_ORDER_STATUS: unsupported target status'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order FROM public.dh_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  v_admin := public.is_admin();
  v_is_customer := COALESCE(v_profile.role = 'customer' AND v_profile.is_active, false)
    AND v_order.customer_id = v_uid;
  v_is_assigned_rider := v_order.rider_id = v_uid AND public.dh_is_approved_rider(v_uid);

  IF p_target_status = 'accepted' THEN
    RAISE EXCEPTION 'DH_INVALID_ORDER_TRANSITION: use dh_claim_order or dh_admin_assign_order'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_status = 'picked_up' THEN
    IF NOT v_is_assigned_rider THEN
      RAISE EXCEPTION 'DH_ORDER_NOT_ASSIGNED_TO_RIDER: only the assigned rider can confirm pickup'
        USING ERRCODE = '42501';
    END IF;
    IF v_order.status <> 'accepted' THEN
      RAISE EXCEPTION 'DH_INVALID_ORDER_TRANSITION: pickup requires an accepted order'
        USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.dh_order_proofs
      WHERE order_id = p_order_id AND proof_type = 'pickup'
    ) THEN
      RAISE EXCEPTION 'DH_PROOF_REQUIRED: record pickup proof before pickup'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public.dh_orders
    SET status = 'picked_up', picked_up_at = now()
    WHERE id = p_order_id
    RETURNING * INTO v_order;

    INSERT INTO public.dh_order_status_history (
      order_id, from_status, to_status, changed_by, actor_role, reason
    ) VALUES (p_order_id, 'accepted', 'picked_up', v_uid, 'rider', p_reason);
    RETURN v_order;
  END IF;

  IF p_target_status = 'delivered' THEN
    -- Deliberately rider-only: customers, other riders and even admins cannot
    -- complete a delivery without being the assigned rider.
    IF NOT v_is_assigned_rider THEN
      RAISE EXCEPTION 'DH_ORDER_NOT_ASSIGNED_TO_RIDER: only the assigned rider can complete delivery'
        USING ERRCODE = '42501';
    END IF;
    IF v_order.status <> 'picked_up' THEN
      RAISE EXCEPTION 'DH_INVALID_ORDER_TRANSITION: delivery requires a picked-up order'
        USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.dh_order_proofs
      WHERE order_id = p_order_id AND proof_type = 'delivery'
    ) THEN
      RAISE EXCEPTION 'DH_PROOF_REQUIRED: record delivery proof before completing'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public.dh_orders
    SET status = 'delivered', delivered_at = now()
    WHERE id = p_order_id
    RETURNING * INTO v_order;

    UPDATE public.dh_order_assignments
    SET status = 'completed', ended_at = now()
    WHERE order_id = p_order_id AND status = 'active';

    IF v_order.cod_amount > 0 THEN
      INSERT INTO public.dh_cod_collections (
        order_id, rider_id, expected_amount, collected_amount,
        status, collected_at
      ) VALUES (
        p_order_id, v_uid, v_order.cod_amount, v_order.cod_amount,
        'pending_deposit', now()
      )
      ON CONFLICT (order_id) DO NOTHING;
    END IF;

    IF v_order.rider_earning > 0 THEN
      INSERT INTO public.dh_rider_earnings_ledger (
        rider_id, order_id, entry_type, amount, status, description,
        created_by, available_at
      ) VALUES (
        v_uid, p_order_id, 'delivery_earning', v_order.rider_earning,
        'available', 'Delivery earning', v_uid, now()
      )
      ON CONFLICT DO NOTHING;
    END IF;

    PERFORM public.dh_refresh_rider_duty_after_order(v_uid);

    INSERT INTO public.dh_order_status_history (
      order_id, from_status, to_status, changed_by, actor_role, reason
    ) VALUES (p_order_id, 'picked_up', 'delivered', v_uid, 'rider', p_reason);
    RETURN v_order;
  END IF;

  -- Cancellation rules.
  v_old_status := v_order.status;
  IF v_old_status = 'pending' THEN
    IF NOT (v_is_customer OR v_admin) THEN
      RAISE EXCEPTION 'DH_FORBIDDEN: only the customer or an admin can cancel a pending order'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_old_status = 'accepted' THEN
    IF NOT (v_is_customer OR v_is_assigned_rider OR v_admin) THEN
      RAISE EXCEPTION 'DH_FORBIDDEN: not allowed to cancel this order'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'DH_INVALID_ORDER_TRANSITION: picked-up or terminal orders cannot be cancelled'
      USING ERRCODE = '42501';
  END IF;

  v_rider_id := v_order.rider_id;

  UPDATE public.dh_orders
  SET status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = v_uid,
      cancellation_reason = p_reason
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  UPDATE public.dh_order_assignments
  SET status = 'cancelled', ended_at = now(), ended_reason = COALESCE(p_reason, 'Order cancelled')
  WHERE order_id = p_order_id AND status = 'active';

  IF v_rider_id IS NOT NULL THEN
    PERFORM public.dh_refresh_rider_duty_after_order(v_rider_id);
  END IF;

  INSERT INTO public.dh_order_status_history (
    order_id, from_status, to_status, changed_by, actor_role, reason
  ) VALUES (
    p_order_id,
    v_old_status,
    'cancelled',
    v_uid,
    CASE WHEN v_admin THEN 'admin' WHEN v_is_assigned_rider THEN 'rider' ELSE 'customer' END,
    p_reason
  );

  RETURN v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_admin_set_rider_approval(
  p_rider_id uuid,
  p_status text,
  p_service_area_id uuid DEFAULT NULL
)
RETURNS public.dh_rider_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rider public.dh_rider_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'DH_FORBIDDEN: admin required' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('pending', 'approved', 'rejected', 'suspended') THEN
    RAISE EXCEPTION 'DH_INVALID_ORDER_STATUS: invalid rider approval status'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_rider FROM public.dh_rider_profiles WHERE user_id = p_rider_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rider profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_status = 'approved' THEN
    UPDATE public.dh_rider_profiles
    SET approval_status = 'approved',
        approved_at = now(),
        approved_by = v_uid,
        service_area_id = COALESCE(p_service_area_id, service_area_id)
    WHERE user_id = p_rider_id
    RETURNING * INTO v_rider;

    UPDATE public.profiles SET role = 'rider' WHERE id = p_rider_id;
  ELSE
    UPDATE public.dh_rider_profiles
    SET approval_status = p_status,
        approved_at = CASE WHEN p_status = 'pending' THEN NULL ELSE approved_at END,
        approved_by = CASE WHEN p_status = 'pending' THEN NULL ELSE approved_by END,
        service_area_id = COALESCE(p_service_area_id, service_area_id)
    WHERE user_id = p_rider_id
    RETURNING * INTO v_rider;

    UPDATE public.dh_rider_duty
    SET status = 'offline', is_available = false
    WHERE rider_id = p_rider_id;

    UPDATE public.profiles SET role = 'customer' WHERE id = p_rider_id;
    INSERT INTO public.dh_customer_profiles (user_id, full_name, phone)
    SELECT p.id, p.full_name, p.phone FROM public.profiles p WHERE p.id = p_rider_id
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN v_rider;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Private storage buckets and policies
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
VALUES (
  'deliveryhobe-proofs',
  'deliveryhobe-proofs',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
VALUES (
  'deliveryhobe-documents',
  'deliveryhobe-documents',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.dh_storage_order_id(p_name text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_name !~* '^orders/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$' THEN
    RETURN NULL;
  END IF;
  RETURN split_part(p_name, '/', 2)::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_storage_owner_id(p_name text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_name !~* '^riders/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$' THEN
    RETURN NULL;
  END IF;
  RETURN split_part(p_name, '/', 2)::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- Proof photos: orders/<order_id>/<filename>
DROP POLICY IF EXISTS deliveryhobe_proofs_select ON storage.objects;
CREATE POLICY deliveryhobe_proofs_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'deliveryhobe-proofs'
    AND (
      public.is_admin()
      OR (
        public.dh_storage_order_id(name) IS NOT NULL
        AND public.dh_can_view_order(public.dh_storage_order_id(name))
      )
    )
  );

DROP POLICY IF EXISTS deliveryhobe_proofs_insert ON storage.objects;
CREATE POLICY deliveryhobe_proofs_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'deliveryhobe-proofs'
    AND (
      public.is_admin()
      OR (
        public.dh_storage_order_id(name) IS NOT NULL
        AND public.dh_is_assigned_rider(public.dh_storage_order_id(name))
      )
    )
  );

DROP POLICY IF EXISTS deliveryhobe_proofs_update ON storage.objects;
CREATE POLICY deliveryhobe_proofs_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'deliveryhobe-proofs'
    AND (
      public.is_admin()
      OR (
        public.dh_storage_order_id(name) IS NOT NULL
        AND public.dh_is_assigned_rider(public.dh_storage_order_id(name))
      )
    )
  )
  WITH CHECK (
    bucket_id = 'deliveryhobe-proofs'
    AND (
      public.is_admin()
      OR (
        public.dh_storage_order_id(name) IS NOT NULL
        AND public.dh_is_assigned_rider(public.dh_storage_order_id(name))
      )
    )
  );

DROP POLICY IF EXISTS deliveryhobe_proofs_delete ON storage.objects;
CREATE POLICY deliveryhobe_proofs_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'deliveryhobe-proofs' AND public.is_admin());

-- KYC / sensitive rider documents: riders/<rider_id>/<filename>
DROP POLICY IF EXISTS deliveryhobe_documents_select ON storage.objects;
CREATE POLICY deliveryhobe_documents_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'deliveryhobe-documents'
    AND (
      public.is_admin()
      OR public.dh_storage_owner_id(name) = auth.uid()
    )
  );

DROP POLICY IF EXISTS deliveryhobe_documents_insert ON storage.objects;
CREATE POLICY deliveryhobe_documents_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'deliveryhobe-documents'
    AND public.dh_storage_owner_id(name) = auth.uid()
  );

DROP POLICY IF EXISTS deliveryhobe_documents_update ON storage.objects;
CREATE POLICY deliveryhobe_documents_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'deliveryhobe-documents'
    AND (
      public.is_admin()
      OR public.dh_storage_owner_id(name) = auth.uid()
    )
  )
  WITH CHECK (
    bucket_id = 'deliveryhobe-documents'
    AND (
      public.is_admin()
      OR public.dh_storage_owner_id(name) = auth.uid()
    )
  );

DROP POLICY IF EXISTS deliveryhobe_documents_delete ON storage.objects;
CREATE POLICY deliveryhobe_documents_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'deliveryhobe-documents' AND public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. Grants and revokes
-- ---------------------------------------------------------------------------
REVOKE ALL ON TABLE
  public.dh_pricing_config,
  public.dh_service_areas,
  public.dh_customer_profiles,
  public.dh_customer_addresses,
  public.dh_rider_profiles,
  public.dh_rider_duty,
  public.dh_fee_quotes,
  public.dh_orders,
  public.dh_order_status_history,
  public.dh_order_assignments,
  public.dh_order_proofs,
  public.dh_cod_collections,
  public.dh_rider_earnings_ledger,
  public.dh_complaints,
  public.dh_feedback
FROM anon, public;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.dh_pricing_config,
  public.dh_service_areas,
  public.dh_customer_profiles,
  public.dh_customer_addresses,
  public.dh_rider_profiles,
  public.dh_rider_duty,
  public.dh_fee_quotes,
  public.dh_orders,
  public.dh_order_status_history,
  public.dh_order_assignments,
  public.dh_order_proofs,
  public.dh_cod_collections,
  public.dh_rider_earnings_ledger,
  public.dh_complaints,
  public.dh_feedback
TO authenticated;

REVOKE ALL ON FUNCTION
  public.dh_touch_updated_at(),
  public.dh_protect_rider_profile(),
  public.dh_protect_customer_profile(),
  public.dh_validate_fee_quote(),
  public.dh_validate_order(),
  public.dh_validate_complaint(),
  public.dh_validate_feedback(),
  public.dh_handle_new_user(),
  public.dh_refresh_rider_duty_after_order(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
  public.dh_has_role(text, uuid),
  public.dh_is_approved_rider(uuid),
  public.dh_can_view_order(uuid, uuid),
  public.dh_customer_owns_order(uuid, uuid),
  public.dh_is_assigned_rider(uuid, uuid),
  public.dh_storage_order_id(text),
  public.dh_storage_owner_id(text),
  public.dh_list_available_orders(),
  public.dh_set_rider_duty(text, uuid, double precision, double precision),
  public.dh_claim_order(uuid),
  public.dh_admin_assign_order(uuid, uuid),
  public.dh_record_proof(uuid, text, text, text, boolean, text),
  public.dh_transition_order(uuid, text, text),
  public.dh_admin_set_rider_approval(uuid, text, uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.dh_has_role(text, uuid),
  public.dh_is_approved_rider(uuid),
  public.dh_can_view_order(uuid, uuid),
  public.dh_customer_owns_order(uuid, uuid),
  public.dh_is_assigned_rider(uuid, uuid),
  public.dh_storage_order_id(text),
  public.dh_storage_owner_id(text),
  public.dh_list_available_orders(),
  public.dh_set_rider_duty(text, uuid, double precision, double precision),
  public.dh_claim_order(uuid),
  public.dh_admin_assign_order(uuid, uuid),
  public.dh_record_proof(uuid, text, text, text, boolean, text),
  public.dh_transition_order(uuid, text, text),
  public.dh_admin_set_rider_approval(uuid, text, uuid)
TO authenticated;
