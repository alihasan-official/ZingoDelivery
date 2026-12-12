-- ============================================================================
-- Migration: 028_performance_indexes.sql
-- Targeted index additions for hot lookup paths found in the RPCs and
-- triggers across migrations 001-027. Every statement is idempotent
-- (CREATE INDEX IF NOT EXISTS) and additive only.
-- ============================================================================

-- delivery_stops.order_id: used by my_stop_status/eta lookups in the
-- customer tracking projection (027), stop lookups by order, and trip
-- stop links.
CREATE INDEX IF NOT EXISTS idx_delivery_stops_order
  ON public.delivery_stops (order_id);

-- delivery_trips.zone_id: admin trip board / open-trip listings grouped
-- by zone.
CREATE INDEX IF NOT EXISTS idx_delivery_trips_zone
  ON public.delivery_trips (zone_id);

-- delivery_trips.status: open/active trip listings
-- (get_open_trips, claim paths, admin board).
CREATE INDEX IF NOT EXISTS idx_delivery_trips_status
  ON public.delivery_trips (status);

-- orders (zone_id, status): the legacy pool and auto-dispatch candidate
-- queries filter by zone and status together.
CREATE INDEX IF NOT EXISTS idx_orders_zone_status
  ON public.orders (zone_id, status);

-- orders (trip_id, status): trip-scoped order lookups (order detail,
-- trip membership checks) combined.
CREATE INDEX IF NOT EXISTS idx_orders_trip_status
  ON public.orders (trip_id, status);

-- rider_locations is queried by updated_at for freshness checks in the
-- tracking projection and sequencing; keep it hot.
CREATE INDEX IF NOT EXISTS idx_rider_locations_updated_at
  ON public.rider_locations (updated_at);

-- cod_ledger (order_id) is already UNIQUE; the status filter for COD
-- headroom is already indexed (idx_cod_ledger_status).
-- rider_pickup_completions is already uniquely keyed by
-- (order_id, stop_key).

-- trip_stop_orders (order_id) is already uniquely keyed.
-- order_items / fulfillment_tasks / order_status_events are already
-- indexed in 001/009.

-- deliveries for a specific order (018/027 stops_before_mine joins on
-- order_id) — covered by idx_delivery_stops_order above.

ANALYZE;
