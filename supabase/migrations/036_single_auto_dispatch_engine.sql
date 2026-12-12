-- ============================================================================
-- 036: Single auto-dispatch creation engine (Wave 8)
--
-- Before this wave two engines could create trips: the DB-native engine
-- (run_auto_dispatch_db, migration 023, advisory-locked, scheduled by
-- pg_cron) and the TypeScript engine (lib/delivery/autoDispatch.ts,
-- reached via the HTTP cron route and Admin "Run now", locked via the
-- automation_runs unique index). They used different locks, so they
-- could run concurrently and double-push / race on the same candidates.
--
-- Consolidation:
--   * Creation (expire + candidates + clustering + trip creation) lives
--     ONLY in run_auto_dispatch_db(). The TS engine no longer clusters
--     or creates trips; it drains the push outbox and OSRM-optimizes
--     freshly created open trips, then delegates creation to the DB
--     engine (below: service_role may now execute it).
--   * The legacy pg_cron HTTP job 'auto-dispatch' is removed if present;
--     only 'auto-dispatch-db' (every minute) remains scheduled.
--   * The admin wrapper run_auto_dispatch_db_for_admin() (024) stays as
--     the authenticated entry point for Admin "Run now" when no valid
--     service key exists -- it calls the same engine, so Run-now and
--     pg_cron can never diverge.
--
-- Idempotent; safe to re-run. Apply after 035.
-- ============================================================================

GRANT EXECUTE ON FUNCTION public.run_auto_dispatch_db() TO service_role;

COMMENT ON FUNCTION public.run_auto_dispatch_db() IS
  'Single auto-dispatch creation engine (migrations 023/036): expire + cluster + create trips + queue pushes. pg_cron scheduled; service_role (TS drain/optimize pass) and the 024 admin wrapper may also call it. Advisory-locked.';

DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'auto-dispatch') THEN
      PERFORM cron.unschedule('auto-dispatch');
    END IF;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'auto-dispatch-db') THEN
      PERFORM cron.unschedule('auto-dispatch-db');
    END IF;
    PERFORM cron.schedule(
      'auto-dispatch-db',
      '* * * * *',
      $job$SELECT public.run_auto_dispatch_db();$job$
    );
  END IF;
END $$;
