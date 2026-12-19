-- Migration: 065_disable_obsolete_pricing_rpcs.sql
--
-- The shared production database also carries migrations from another branch
-- (059-061). Those functions implement the obsolete 15 BDT/km "ceil per started
-- km" pricing model and an offer-gated personal-shopping dispatch path. Main's
-- checkout and rider app do not call any of them:
--
--   * checkout: public.place_cod_order(9 named args) restores the approved
--     rule (30 BDT base, 30 + 5 * (km - 3) above 3 km, + 5 BDT platform fee);
--   * rider pool: public.get_available_rider_orders() and
--     public.claim_order_by_rider(uuid) implement rider-first claiming;
--   * GPS: the 8-argument update_rider_location overload.
--
-- This migration only removes client execution rights from the conflicting
-- functions/overloads. It does not drop functions, change pricing settings,
-- touch orders/financial records, or delete migration history. Service-role
-- and admin-only background jobs keep their existing privileges.

-- Obsolete pricing engine: reads platform_settings.additional_fee_per_km=15
-- with rounding_policy='ceil' and produces 30 + 15 * ceil(km - 3).
REVOKE ALL ON FUNCTION public.calculate_delivery_fee(numeric)
  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.quote_delivery_pricing(
  double precision, double precision, double precision, double precision
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.delivery_fee_rule_snapshot()
  FROM PUBLIC, anon, authenticated;

-- Other-branch order-placement overload: accepts client-supplied fees, omits
-- the 5 BDT platform fee, and starts in ready_for_pickup/confirmed. Main's
-- 9-argument overload is intentionally left untouched.
REVOKE ALL ON FUNCTION public.place_cod_order(
  uuid, text, text, text, double precision, double precision,
  numeric, text, numeric, numeric, jsonb
) FROM PUBLIC, anon, authenticated;

-- Legacy GPS overloads. The 2/3-argument variants write columns that no longer
-- exist on rider_locations (lat/lng/heading), and the per-order 4-argument
-- variant bypasses the modern eligibility model. The 8-argument overload used
-- by web and Android remains granted.
REVOKE ALL ON FUNCTION public.update_rider_location(
  double precision, double precision, double precision
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_rider_location(
  uuid, double precision, double precision
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_rider_location(
  uuid, double precision, double precision, double precision
) FROM PUBLIC, anon, authenticated;

-- Offer-gated, personal-shopping-only proximity pool from migration 057.
-- It never returns rider-first pending orders and must not be called by apps.
REVOKE ALL ON FUNCTION public.get_nearby_rider_orders(
  double precision, double precision, double precision
) FROM PUBLIC, anon, authenticated;
