-- ============================================================================
-- 037: Measured-pattern indexes (Wave 9)
--
-- Additive only, each tied to a concrete hot predicate in the current
-- code (no speculative indexes):
--
-- 1. orders (rider_id, status): the eligible-rider NOT EXISTS probe
--    (get_eligible_rider_ids_for_cod, 019), the GPS heartbeat's
--    eligible-order count and compatibility fan-out (008/034), and the
--    rider panel's active-order list all filter rider + status together.
--    001 only has single-column rider_id / status indexes.
--
-- 2. cod_ledger (rider_id) WHERE status = 'pending_deposit': the COD
--    headroom SUM in get_eligible_rider_ids_for_cod (and the matching
--    check in claim_delivery_trip) filters exactly rider + pending.
--
-- 3. Widen idx_delivery_trips_open from status='open' to
--    status IN ('open','claimed'): the wave-8 optimize pass selects
--    recent open/claimed trips by created_at, which the open-only
--    partial index cannot serve for claimed rows.
--
-- Deliberately NOT added (audited, already covered):
--   * tracking lookup by phone+order_number -- order_number is UNIQUE
--     (001), so the phone predicate applies after a PK probe.
--   * delivery_stops by trip -- (trip_id, sequence) exists (016) and a
--     trip has at most a handful of stops.
--   * outbox drain -- partial pending index exists (023).
--   * profiles role/availability -- rider table is tiny (single city).
--
-- Idempotent; safe to re-run. Apply after 036.
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_orders_rider_status
  ON public.orders (rider_id, status);

CREATE INDEX IF NOT EXISTS idx_cod_ledger_rider_pending
  ON public.cod_ledger (rider_id)
  WHERE status = 'pending_deposit';

DROP INDEX IF EXISTS public.idx_delivery_trips_open;
CREATE INDEX idx_delivery_trips_open
  ON public.delivery_trips (status, created_at ASC)
  WHERE status IN ('open', 'claimed');

ANALYZE public.orders;
ANALYZE public.cod_ledger;
ANALYZE public.delivery_trips;
