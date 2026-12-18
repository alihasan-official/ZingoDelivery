-- Platform fee submissions: rider submits daily platform fee (5 taka per delivered order).

CREATE TABLE IF NOT EXISTS public.platform_fee_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  day date NOT NULL,
  delivered_count integer NOT NULL DEFAULT 0,
  amount numeric(10, 2) NOT NULL DEFAULT 0,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT platform_fee_submissions_rider_day_unique UNIQUE (rider_id, day)
);

ALTER TABLE public.platform_fee_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_fee_submissions_admin_all ON public.platform_fee_submissions;
CREATE POLICY platform_fee_submissions_admin_all ON public.platform_fee_submissions
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS platform_fee_submissions_select_own ON public.platform_fee_submissions;
CREATE POLICY platform_fee_submissions_select_own ON public.platform_fee_submissions
  FOR SELECT TO authenticated
  USING (rider_id = auth.uid());

DROP POLICY IF EXISTS platform_fee_submissions_insert_own ON public.platform_fee_submissions;
CREATE POLICY platform_fee_submissions_insert_own ON public.platform_fee_submissions
  FOR INSERT TO authenticated
  WITH CHECK (rider_id = auth.uid());

DROP POLICY IF EXISTS platform_fee_submissions_update_own ON public.platform_fee_submissions;
CREATE POLICY platform_fee_submissions_update_own ON public.platform_fee_submissions
  FOR UPDATE TO authenticated
  USING (rider_id = auth.uid())
  WITH CHECK (rider_id = auth.uid());

REVOKE ALL ON public.platform_fee_submissions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_fee_submissions TO authenticated;

CREATE INDEX IF NOT EXISTS idx_platform_fee_submissions_rider_day
  ON public.platform_fee_submissions (rider_id, day DESC);
