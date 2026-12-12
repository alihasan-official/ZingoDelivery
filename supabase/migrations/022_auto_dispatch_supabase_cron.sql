-- ============================================================================
-- Migration: 022_auto_dispatch_supabase_cron.sql
-- Optional scheduler: instead of an external cron service (cron-job.org,
-- Vercel Cron, GitHub Actions), Supabase itself calls the auto-dispatch
-- endpoint every minute via pg_cron + pg_net.
--
-- Pieces:
--   * Extensions pg_cron, pg_net, supabase_vault (idempotent).
--   * public.invoke_auto_dispatch_cron(): reads the bearer secret from
--     Vault (decrypted_secrets) and fires an async HTTP GET at the
--     deployed /api/cron/auto-dispatch endpoint with
--     Authorization: Bearer <secret>. Returns the pg_net request id, or
--     NULL (quiet no-op) while the vault secret has not been stored yet,
--     so the job can be scheduled before the secret is entered.
--   * A pg_cron job named 'auto-dispatch' on '* * * * *' (every minute)
--     invoking that function. Re-running this migration replaces the job.
--
-- ONE-TIME SETUP after running this migration (SQL editor, postgres db):
-- store the SAME value that Vercel has in CRON_SECRET, e.g.
--   SELECT vault.create_secret(
--     'PASTE_THE_CRON_SECRET_HERE',
--     'auto_dispatch_cron_secret',
--     'Auto-dispatch cron endpoint bearer secret (migration 022)'
--   );
-- Rotate later with vault.update_secret(); remove the scheduler with
--   SELECT cron.unschedule('auto-dispatch');
-- Verify with:
--   SELECT jobid, jobname, schedule, active FROM cron.job;
--   SELECT status_code, error_msg FROM net._http_response
--     ORDER BY created DESC LIMIT 5;
--
-- Endpoint timeout is 60s: a full engine pass (expiry + batching + OSRM
-- optimization + pushes) can exceed pg_net's 2s default. pg_net calls are
-- async — the app response lands in net._http_response.
--
-- The secret never appears in this file or in git; the job SQL references
-- only the vault entry name. Function execution is revoked from API roles;
-- pg_cron runs it as the job owner (postgres).
--
-- Run after 021_auto_dispatch_safety.sql. Entirely optional: the app is
-- unchanged with or without it, and the endpoint stays locked by
-- CRON_SECRET. If the deployed domain changes, update v_url below.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS supabase_vault;

CREATE OR REPLACE FUNCTION public.invoke_auto_dispatch_cron()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_secret text;
  v_url constant text := 'https://zingodelivery.vercel.app/api/cron/auto-dispatch';
BEGIN
  SELECT s.secret INTO v_secret
  FROM vault.decrypted_secrets AS s
  WHERE s.name = 'auto_dispatch_cron_secret'
  LIMIT 1;

  IF v_secret IS NULL OR v_secret = '' THEN
    RETURN NULL;
  END IF;

  RETURN net.http_get(
    url => v_url,
    headers => jsonb_build_object('Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds => 60000
  );
END;
$$;

REVOKE ALL ON FUNCTION public.invoke_auto_dispatch_cron() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.invoke_auto_dispatch_cron() IS
  'pg_cron target (migration 022): GETs the auto-dispatch endpoint with the Vault-stored CRON_SECRET. No-op until the secret is stored.';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'auto-dispatch') THEN
    PERFORM cron.unschedule('auto-dispatch');
  END IF;

  PERFORM cron.schedule(
    'auto-dispatch',
    '* * * * *',
    $job$SELECT public.invoke_auto_dispatch_cron();$job$
  );
END;
$$;
