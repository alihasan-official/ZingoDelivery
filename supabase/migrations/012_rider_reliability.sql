-- ============================================================================
-- Migration: 012_rider_reliability.sql
-- Release 3: rider availability, earnings summary, COD deposit requests,
-- and rider delivery-issue reports. All statements are idempotent.
-- Run after 011_trust.sql.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Rider availability (on duty / off duty). The web app enforces it in the
--    claim server action; admin-assigned orders are unaffected.
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true;

-- ----------------------------------------------------------------------------
-- 2. COD deposit requests (rider tells admin "I deposited ৳X, please verify")
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cod_deposit_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  amount numeric(12, 2) NOT NULL
    CONSTRAINT cod_deposit_requests_amount_check CHECK (amount > 0),
  note text
    CONSTRAINT cod_deposit_requests_note_check
    CHECK (note IS NULL OR char_length(note) <= 300),
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT cod_deposit_requests_status_check
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cod_deposit_requests_rider
  ON public.cod_deposit_requests (rider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cod_deposit_requests_status
  ON public.cod_deposit_requests (status, created_at DESC);

ALTER TABLE public.cod_deposit_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cod_deposit_requests_select ON public.cod_deposit_requests;
CREATE POLICY cod_deposit_requests_select ON public.cod_deposit_requests
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS cod_deposit_requests_insert ON public.cod_deposit_requests;
CREATE POLICY cod_deposit_requests_insert ON public.cod_deposit_requests
  FOR INSERT TO authenticated
  WITH CHECK (rider_id = auth.uid());

DROP POLICY IF EXISTS cod_deposit_requests_update ON public.cod_deposit_requests;
CREATE POLICY cod_deposit_requests_update ON public.cod_deposit_requests
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.cod_deposit_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.cod_deposit_requests TO authenticated;

DROP TRIGGER IF EXISTS cod_deposit_requests_set_updated_at
  ON public.cod_deposit_requests;
CREATE TRIGGER cod_deposit_requests_set_updated_at
  BEFORE UPDATE ON public.cod_deposit_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_row_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Rider delivery-issue reports (customer unavailable, wrong address, ...)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rider_issue_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  category text NOT NULL
    CONSTRAINT rider_issue_reports_category_check
    CHECK (category IN (
      'customer_unavailable',
      'wrong_address',
      'item_issue',
      'payment_issue',
      'accident',
      'other'
    )),
  note text
    CONSTRAINT rider_issue_reports_note_check
    CHECK (note IS NULL OR char_length(note) <= 500),
  status text NOT NULL DEFAULT 'open'
    CONSTRAINT rider_issue_reports_status_check
    CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rider_issue_reports_rider
  ON public.rider_issue_reports (rider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rider_issue_reports_order
  ON public.rider_issue_reports (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rider_issue_reports_status
  ON public.rider_issue_reports (status, created_at DESC);

ALTER TABLE public.rider_issue_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rider_issue_reports_select ON public.rider_issue_reports;
CREATE POLICY rider_issue_reports_select ON public.rider_issue_reports
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS rider_issue_reports_insert ON public.rider_issue_reports;
CREATE POLICY rider_issue_reports_insert ON public.rider_issue_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    rider_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id = order_id AND o.rider_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS rider_issue_reports_update ON public.rider_issue_reports;
CREATE POLICY rider_issue_reports_update ON public.rider_issue_reports
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.rider_issue_reports FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.rider_issue_reports TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Admin alerts for deposit requests / issue reports reuse notifications
--    ('system' type addressed to active admins only).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS notifications_insert ON public.notifications;
CREATE POLICY notifications_insert ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      type IN ('support_new', 'system')
      AND public.is_active_admin(user_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Rider earnings summary (own delivered orders only)
--    Earnings = rider_cost (payout) per delivered order.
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
