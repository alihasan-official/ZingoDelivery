-- ============================================================================
-- Migration: 043_website_importer_autosync.sql
-- Zero-manual automatic sync for the website importer (migration 042).
--
-- What this does, with NO secrets to enter by hand:
--   * Creates public.website_import_settings (singleton row id = 1).
--     Its cron_secret is GENERATED HERE in the database — nothing to paste,
--     nothing in git. Row-level security is enabled with NO policies, so
--     only the service role (used by the Next.js cron route) and postgres
--     (used by pg_cron) can read it; anon/authenticated get nothing.
--   * site_url defaults to the production domain; update it in this table
--     if the deployed domain ever changes (same caveat as migration 022).
--   * public.invoke_website_import_cron() reads the settings row and fires
--     an async HTTP GET at /api/cron/website-imports with
--     Authorization: Bearer <generated secret> via pg_net. The endpoint
--     accepts this DB-stored secret (it also still accepts the CRON_SECRET
--     env var for external crons such as cron-job.org).
--   * A pg_cron job 'website-imports-auto-sync' runs it every minute.
--     Re-running this migration replaces the job.
--
-- Verify with:
--   SELECT jobid, jobname, schedule, active FROM cron.job;
--   SELECT status_code, error_msg FROM net._http_response
--     ORDER BY created DESC LIMIT 5;
-- Remove the scheduler with:
--   SELECT cron.unschedule('website-imports-auto-sync');
--
-- Run after 042_website_importer.sql. Applying migrations automatically:
-- `npm run setup:website-importer` (local) or the GitHub Action
-- apply-supabase-migrations.yml (on push) both use
-- scripts/apply-migrations.mjs with a Supabase access token.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.website_import_settings (
  id int PRIMARY KEY CHECK (id = 1),
  -- Generated in-database; never entered by hand, never committed to git.
  cron_secret text NOT NULL DEFAULT (
    replace(gen_random_uuid()::text, '-', '')
    || replace(gen_random_uuid()::text, '-', '')
  ),
  site_url text NOT NULL DEFAULT 'https://zingodelivery.vercel.app',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.website_import_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.website_import_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.website_import_settings FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.website_import_settings IS
  'Website importer singleton settings (migration 043). Holds the DB-generated cron bearer secret read by pg_cron and validated by /api/cron/website-imports via the service role. No RLS policies: service_role/postgres only.';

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
    timeout_milliseconds => 60000
  );
END;
$$;

REVOKE ALL ON FUNCTION public.invoke_website_import_cron() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.invoke_website_import_cron() IS
  'pg_cron target (migration 043): GETs the website-imports cron endpoint with the DB-generated secret from website_import_settings. No-op until the settings row exists.';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'website-imports-auto-sync') THEN
    PERFORM cron.unschedule('website-imports-auto-sync');
  END IF;

  PERFORM cron.schedule(
    'website-imports-auto-sync',
    '* * * * *',
    $job$SELECT public.invoke_website_import_cron();$job$
  );
END;
$$;
