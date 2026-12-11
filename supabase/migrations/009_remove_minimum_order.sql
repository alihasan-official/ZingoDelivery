-- 009_remove_minimum_order.sql
-- Anyone can order any amount (a non-empty cart is still required by
-- place_cod_order). Data-only change: no schema or function modifications.
-- The minimum check in place_cod_order compares against this column, so
-- 0 disables it per zone. Reversible any time from Admin -> Zones.

UPDATE public.zones
SET min_order_amount = 0
WHERE min_order_amount <> 0;
