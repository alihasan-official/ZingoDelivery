-- Migration: 010_ops_clarity.sql
-- Sprint 1: customer timeline access, rider payout clarity, and admin timing.
-- All statements are idempotent.

-- ----------------------------------------------------------------------------
-- 1. Customers can read the status history for their own orders.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS order_status_events_customer_select
  ON public.order_status_events;
CREATE POLICY order_status_events_customer_select
  ON public.order_status_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id = order_status_events.order_id
        AND o.customer_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 2. Rider payout map for unclaimed pool orders and the rider's active orders.
-- The dispatch RPCs intentionally return only rider-safe fields. This companion
-- exposes just the delivery payout on orders the rider can already see. It never
-- returns supplier names, purchase costs, margins, or other riders' orders.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_rider_payouts()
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
    'pool', COALESCE((
      SELECT jsonb_object_agg(o.id::text, o.rider_cost)
      FROM public.orders AS o
      WHERE o.rider_id IS NULL
        AND o.status IN ('confirmed', 'preparing', 'ready_for_pickup')
    ), '{}'::jsonb),
    'active', COALESCE((
      SELECT jsonb_object_agg(o.id::text, o.rider_cost)
      FROM public.orders AS o
      WHERE o.rider_id = v_uid
        AND o.status IN (
          'confirmed',
          'preparing',
          'ready_for_pickup',
          'out_for_delivery'
        )
    ), '{}'::jsonb)
  )
  INTO v_result;

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_rider_payouts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_payouts() TO authenticated;
