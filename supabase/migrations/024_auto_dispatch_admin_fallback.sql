-- ============================================================================
-- Migration: 024_auto_dispatch_admin_fallback.sql
-- Lets Admin -> Trip dispatch -> "Run now" work even when the Vercel
-- SUPABASE_SERVICE_ROLE_KEY is missing or invalid.
--
-- run_auto_dispatch_db() (023) intentionally has no API-role access
-- (pg_cron/internal only). This migration adds a thin SECURITY DEFINER
-- wrapper, run_auto_dispatch_db_for_admin(), granted to authenticated
-- users only, which:
--   1. verifies public.is_admin() (active admin profile for auth.uid()),
--      raising 42501 otherwise;
--   2. delegates to run_auto_dispatch_db().
-- The TypeScript engine calls the wrapper (via the admin session client)
-- only as a fallback when the service-role client is unavailable or
-- rejects its key ("Invalid API key"); the primary path is unchanged.
-- DB-native runs queue push alerts in auto_dispatch_outbox (023) for the
-- TS engine to flush once a valid service key is configured.
--
-- Run after 023_auto_dispatch_db_native.sql. Idempotent.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.run_auto_dispatch_db_for_admin()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  RETURN public.run_auto_dispatch_db();
END;
$$;

REVOKE ALL ON FUNCTION public.run_auto_dispatch_db_for_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_auto_dispatch_db_for_admin() TO authenticated;

COMMENT ON FUNCTION public.run_auto_dispatch_db_for_admin() IS
  'Admin-only wrapper around run_auto_dispatch_db() (migrations 023/024) used by Admin Run-now when the service key is unavailable/invalid.';
