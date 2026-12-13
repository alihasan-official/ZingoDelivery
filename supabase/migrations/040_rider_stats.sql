-- ============================================================================
-- 040: Rider stats — own rating average + lifetime delivery count
--
-- The rider panel (Earnings / Profile) shows the rider's average customer
-- rating and lifetime deliveries. order_reviews RLS only lets the customer
-- author (or an admin) read a review, so a rider cannot average their own
-- ratings directly. This SECURITY DEFINER function returns aggregates for
-- auth.uid() only — never another rider's rows — following the same guard
-- pattern as get_rider_earnings_summary (migration 014).
-- Additive and idempotent. Apply after 039.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_rider_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rating_avg numeric;
  v_rating_count bigint;
  v_total_deliveries bigint;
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

  SELECT
    AVG(r.rider_rating)::numeric,
    COUNT(r.rider_rating)
  INTO v_rating_avg, v_rating_count
  FROM public.order_reviews AS r
  JOIN public.orders AS o ON o.id = r.order_id
  WHERE o.rider_id = v_uid
    AND r.rider_rating IS NOT NULL;

  SELECT COUNT(*)
  INTO v_total_deliveries
  FROM public.orders AS o
  WHERE o.rider_id = v_uid
    AND o.status = 'delivered';

  RETURN jsonb_build_object(
    'rating_avg', v_rating_avg,
    'rating_count', COALESCE(v_rating_count, 0),
    'total_deliveries', COALESCE(v_total_deliveries, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_rider_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_stats() TO authenticated;
