-- ============================================================================
-- Migration: 049_cron_request_budget.sql
--
-- The worker endpoint is allowed to run for up to two minutes (it advances a
-- few bounded steps per pass). pg_net was cancelling the HTTP request after
-- 60 seconds, which recorded phantom timeouts even though the pass was doing
-- useful work. Give the request the same budget as the route.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.invoke_website_import_cron()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_secret text;
  v_url text;
BEGIN
  SELECT s.cron_secret, s.site_url
    INTO v_secret, v_url
  FROM public.website_import_settings AS s
  WHERE s.id = 1;

  IF v_secret IS NULL OR v_secret = '' OR v_url IS NULL OR v_url = '' THEN
    RETURN NULL;
  END IF;

  RETURN net.http_get(
    url => rtrim(v_url, '/') || '/api/cron/website-imports',
    headers => jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds => 110000
  );
END;
$$;

REVOKE ALL ON FUNCTION public.invoke_website_import_cron() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.invoke_website_import_cron() IS
  'pg_cron target: GETs the website-imports cron endpoint with the DB-generated secret. Timeout matches the route maxDuration so long passes are not cancelled mid-flight.';
