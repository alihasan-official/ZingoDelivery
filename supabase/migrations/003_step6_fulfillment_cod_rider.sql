-- ============================================================================
-- ZingoDelivery v3.0 — Step 6 operations support
-- Migration: 003_step6_fulfillment_cod_rider.sql
--
-- Adds the privileged operations the admin COD desk and rider PWA need:
--   * admin user lookup by email / phone / name (auth.users is not exposed)
--   * rider pickup transition (ready_for_pickup -> out_for_delivery)
--   * atomic COD deposit reconciliation with an audit trail
--
-- Run after 001_zingo_schema.sql. Idempotent.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- admin_list_users
-- Lets an admin search auth users by email, phone, or name when promoting a
-- customer to rider. Emails live in auth.users, so this must be SECURITY
-- DEFINER; the admin check keeps the surface closed to everyone else.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_users(p_search text)
RETURNS TABLE (
  id uuid,
  email text,
  full_name text,
  phone text,
  role text,
  is_active boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_search text := lower(btrim(COALESCE(p_search, '')));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF length(v_search) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    u.email::text,
    p.full_name,
    p.phone,
    p.role,
    p.is_active
  FROM public.profiles AS p
  JOIN auth.users AS u ON u.id = p.id
  WHERE lower(COALESCE(u.email, '')) LIKE '%' || v_search || '%'
     OR lower(COALESCE(p.phone, '')) LIKE '%' || v_search || '%'
     OR lower(COALESCE(p.full_name, '')) LIKE '%' || v_search || '%'
  ORDER BY
    (p.role = 'rider') ASC,
    p.created_at DESC
  LIMIT 20;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- mark_order_picked_up
-- Rider-only transition after collecting the packed order from the hub.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_order_picked_up(p_order_id uuid)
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

  IF v_order.status <> 'ready_for_pickup' THEN
    RAISE EXCEPTION 'Order is not ready for pickup'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET status = 'out_for_delivery'
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'out_for_delivery'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_order_picked_up(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_order_picked_up(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- reconcile_cod_payment
-- Admin confirms cash handed over by a rider. A partial deposit keeps the
-- ledger pending; the final deposit flips it to reconciled, marks the order
-- payment as deposited, and stamps the admin + timestamp.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconcile_cod_payment(
  p_ledger_id uuid,
  p_deposited_amount numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ledger public.cod_ledger%ROWTYPE;
  v_outstanding numeric(10, 2);
  v_deposit numeric(10, 2);
  v_new_deposited numeric(10, 2);
  v_status text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_ledger_id IS NULL THEN
    RAISE EXCEPTION 'COD ledger id is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ledger
  FROM public.cod_ledger
  WHERE id = p_ledger_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COD ledger entry not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_ledger.status = 'reconciled' THEN
    RAISE EXCEPTION 'This COD entry is already reconciled'
      USING ERRCODE = '22023';
  END IF;

  v_outstanding := GREATEST(
    v_ledger.collected_amount - v_ledger.deposited_amount,
    0
  );
  v_deposit := round(COALESCE(p_deposited_amount, v_outstanding), 2);

  IF v_deposit < 0 OR v_deposit > v_outstanding THEN
    RAISE EXCEPTION 'Deposit must be between ৳0 and ৳%', v_outstanding
      USING ERRCODE = '22023';
  END IF;

  v_new_deposited := round(v_ledger.deposited_amount + v_deposit, 2);
  v_status := CASE
    WHEN v_new_deposited >= v_ledger.collected_amount THEN 'reconciled'
    ELSE 'pending_deposit'
  END;

  UPDATE public.cod_ledger
  SET deposited_amount = v_new_deposited,
      status = v_status,
      reconciled_by = CASE
        WHEN v_status = 'reconciled' THEN v_uid
        ELSE reconciled_by
      END,
      reconciled_at = CASE
        WHEN v_status = 'reconciled' THEN now()
        ELSE reconciled_at
      END
  WHERE id = p_ledger_id;

  IF v_status = 'reconciled' THEN
    UPDATE public.orders
    SET payment_status = 'deposited'
    WHERE id = v_ledger.order_id
      AND payment_status <> 'deposited';
  END IF;

  RETURN jsonb_build_object(
    'ledger_id', p_ledger_id,
    'order_id', v_ledger.order_id,
    'deposited_amount', v_new_deposited,
    'cash_difference', round(v_ledger.collected_amount - v_new_deposited, 2),
    'status', v_status,
    'reconciled_by', v_uid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_cod_payment(uuid, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_cod_payment(uuid, numeric)
  TO authenticated;
