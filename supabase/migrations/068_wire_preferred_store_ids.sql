-- Migration 068: when an order note is attached, parse the note for store
-- references (by name or slug) and store the matching merchant ids on the
-- order as preferred_store_ids. This supports the multi-store model.

CREATE OR REPLACE FUNCTION public.attach_order_delivery_note(
  p_order_id uuid,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_note text := NULLIF(btrim(p_note), '');
  v_order_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order id is required' USING ERRCODE = '22023';
  END IF;

  IF v_note IS NULL OR char_length(v_note) > 300 THEN
    RAISE EXCEPTION 'Delivery note must be between 1 and 300 characters'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET delivery_note = v_note,
      preferred_store_ids = public.parse_preferred_stores(v_note)
  WHERE id = p_order_id
    AND customer_id = v_uid
    AND status NOT IN ('delivered', 'cancelled')
  RETURNING id INTO v_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found or no longer editable'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'delivery_note', v_note
  );
END;
$$;
