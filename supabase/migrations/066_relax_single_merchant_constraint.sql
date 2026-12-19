-- Migration 066: relax single-merchant constraint to support multi-store orders.
--
-- Previously the trigger `order_items_assign_merchant` rejected any order that
-- contained products from more than one merchant. The Zingo business model
-- (spec §7) allows a rider to visit multiple stores, so an order must be able
-- to contain products from multiple merchants / suppliers.
--
-- This migration replaces the trigger body so it merely stamps orders.merchant_id
-- with the first product's merchant id (when NULL) instead of raising when two
-- different merchants appear in one order. The merchant_id column stays a uuid;
-- multi-merchant orders keep one owner merchant on orders while all items are
-- still recorded individually in order_items.
--
-- Safe to re-run: uses DROP ... IF EXISTS and CREATE OR REPLACE.
-- Does not touch any existing orders, order_items, or financial records.

DROP TRIGGER IF EXISTS order_items_assign_merchant ON public.order_items;

CREATE OR REPLACE FUNCTION public.assign_order_merchant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_merchant uuid;
BEGIN
  SELECT merchant_id INTO v_merchant
  FROM public.products WHERE id = NEW.product_id;

  IF v_merchant IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.merchants
    WHERE id = v_merchant
      AND is_active
      AND NOT is_suspended
  ) THEN
    RAISE EXCEPTION 'This store is not accepting orders right now'
      USING ERRCODE = '22023';
  END IF;

  -- Stamp the order with the first product's merchant as owner, but never
  -- reject an order because its items come from multiple merchants.
  IF NEW.order_id IS NOT NULL AND v_merchant IS NOT NULL THEN
    UPDATE public.orders
    SET merchant_id = COALESCE(orders.merchant_id, v_merchant)
    WHERE id = NEW.order_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS order_items_assign_merchant ON public.order_items;
CREATE TRIGGER order_items_assign_merchant
  AFTER INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.assign_order_merchant();
