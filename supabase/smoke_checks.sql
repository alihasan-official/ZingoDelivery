-- ============================================================================
-- Post-migration smoke checks for waves 1-10 (migrations 029-038).
-- Run in the Supabase SQL Editor AFTER applying 029..038 in numeric
-- order. Read-only: every statement is a SELECT, safe to re-run.
-- Expected results are noted next to each check.
-- ============================================================================

-- 1) Wave 1 constraints exist.
--    Expect: orders_delivery_lat_range, orders_delivery_lng_range,
--    delivery_stops_sequence_nonnegative,
--    delivery_stops_eta_minutes_nonnegative.
SELECT conname
FROM pg_constraint
WHERE conname IN (
  'orders_delivery_lat_range',
  'orders_delivery_lng_range',
  'delivery_stops_sequence_nonnegative',
  'delivery_stops_eta_minutes_nonnegative'
)
ORDER BY conname;

-- 2) At most one active trip per rider (index may be absent if legacy
--    duplicates existed at apply time; if absent, clean duplicates and
--    re-run migration 029).
--    Expect: either the index row, or a NOTICE was raised in the 029 run
--    and duplicates need manual cleanup first.
SELECT indexname FROM pg_indexes
WHERE indexname = 'delivery_trips_one_active_per_rider_uidx';

--    Duplicate active trips per rider (must return 0 rows):
SELECT rider_id, COUNT(*) AS active_trips
FROM public.delivery_trips
WHERE rider_id IS NOT NULL
  AND status IN ('open', 'claimed', 'in_progress')
GROUP BY rider_id
HAVING COUNT(*) > 1;

-- 3) Wave 2/3/5 RPCs exist with the expected signatures.
--    Expect: 6 rows (set_order_status, settle_order_cod,
--    complete_rider_delivery, record_trip_stop_exception,
--    update_rider_location).
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'set_order_status',
    'settle_order_cod',
    'complete_rider_delivery',
    'record_trip_stop_exception',
    'update_rider_location',
    'run_auto_dispatch_db'
  )
ORDER BY p.proname;

-- 4) GPS captured_at column present and backfilled.
--    Expect: 1 row, non-null captured_at values.
SELECT COUNT(*) AS total_rows, COUNT(captured_at) AS with_captured_at
FROM public.rider_locations;

-- 5) Tracking throttle table exists (starts empty).
--    Expect: 1 row with 0.
SELECT COUNT(*) AS throttle_rows
FROM public.tracking_lookup_throttle;

-- 6) Single auto-dispatch schedule.
--    Expect: exactly one job, named 'auto-dispatch-db', schedule
--    '* * * * *'. The legacy HTTP job 'auto-dispatch' must be absent.
SELECT jobname, schedule, active
FROM cron.job
WHERE jobname LIKE 'auto-dispatch%'
ORDER BY jobname;

-- 7) Wave 9 indexes present and valid.
--    Expect: 3 rows, all indisvalid = true.
SELECT indexname, indexdef
FROM pg_indexes
WHERE indexname IN (
  'idx_orders_rider_status',
  'idx_cod_ledger_rider_pending',
  'delivery_trips_one_active_per_rider_uidx'
)
ORDER BY indexname;

-- 8) ETA telemetry wired: trigger present, log (optionally) filling.
--    Expect: 1 trigger row; log count grows as trips are sequenced.
SELECT trigger_name
FROM information_schema.triggers
WHERE trigger_name = 'delivery_trips_log_eta';

SELECT COUNT(*) AS eta_log_rows FROM public.eta_computation_log;

-- 9) No order has a wild pin or negative stop sequence/eta (constraints
--    in check 1 make this guaranteed for new writes; this catches any
--    pre-existing rows from before 029).
--    Expect: 0 rows each.
SELECT id FROM public.orders
WHERE (delivery_lat IS NOT NULL AND delivery_lat NOT BETWEEN -90 AND 90)
   OR (delivery_lng IS NOT NULL AND delivery_lng NOT BETWEEN -180 AND 180)
LIMIT 5;

SELECT id FROM public.delivery_stops
WHERE sequence < 0 OR (eta_minutes IS NOT NULL AND eta_minutes < 0)
LIMIT 5;

-- 10) Audit hardening (migration 039): outbox backoff columns + index,
--     push subscription reassignment RPC present and authenticated-only.
--     Expect: 2 column rows; 1 index row; 1 function row with
--     prosecdef = true (SECURITY DEFINER).
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'auto_dispatch_outbox'
  AND column_name IN ('attempt_count', 'next_attempt_at');

SELECT indexname FROM pg_indexes
WHERE indexname = 'idx_auto_dispatch_outbox_due';

SELECT proname, prosecdef
FROM pg_proc
WHERE proname = 'save_push_subscription'
  AND pronamespace = 'public'::regnamespace;
