-- ============================================================================
-- Migration: 048_cron_runtime_key.sql
--
-- The unattended importer needs a privileged Supabase key at runtime. The
-- deploy environment is supposed to supply SUPABASE_SERVICE_ROLE_KEY, but a
-- stale, truncated or misnamed value fails closed: PostgREST answers
-- "Invalid API key", the cron route answers 401, and no import ever runs.
--
-- This migration makes the worker self-healing:
--
--   1. website_import_settings.service_key holds a verified server key.
--      The table is already revoked from anon/authenticated, so the column
--      is readable by postgres/service_role only.
--   2. public.importer_runtime_config(secret) hands that key back ONLY to a
--      caller that presents the scheduler secret (the same 64-character
--      secret pg_cron already uses every minute). The route calls it with
--      the public anon key, so a broken service-role env var can no longer
--      stop background work.
--   3. A repository workflow (repair-service-key.yml) fetches the project's
--      real service key through the Supabase Management API, verifies it
--      against PostgREST and stores it here — no dashboard work for the
--      shop owner.
--
-- The secret is 256 bits of entropy and never leaves the database/app/job
-- logs; the function returns only ok/reason on a mismatch.
-- ============================================================================

ALTER TABLE public.website_import_settings
  ADD COLUMN IF NOT EXISTS service_key text,
  ADD COLUMN IF NOT EXISTS service_key_at timestamptz;

COMMENT ON COLUMN public.website_import_settings.service_key IS
  'Verified server-side Supabase service key, written by .github/workflows/repair-service-key.yml. Read at runtime only through importer_runtime_config() with the scheduler secret. Never exposed to browsers.';

CREATE OR REPLACE FUNCTION public.importer_runtime_config(p_secret text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings public.website_import_settings;
BEGIN
  SELECT * INTO v_settings
  FROM public.website_import_settings
  WHERE id = 1;

  IF v_settings.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'settings-missing');
  END IF;

  IF coalesce(v_settings.cron_secret, '') = ''
     OR p_secret IS NULL
     OR length(p_secret) <> length(v_settings.cron_secret)
     OR p_secret <> v_settings.cron_secret THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'secret-mismatch');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'service_key', nullif(v_settings.service_key, ''),
    'site_url', v_settings.site_url,
    'last_cron_at', v_settings.last_cron_at
  );
END;
$$;

COMMENT ON FUNCTION public.importer_runtime_config(text) IS
  'Secret-gated runtime configuration for the background importer. Returns the stored server key only when the scheduler secret matches.';

REVOKE ALL ON FUNCTION public.importer_runtime_config(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.importer_runtime_config(text)
  TO anon, authenticated, service_role;
