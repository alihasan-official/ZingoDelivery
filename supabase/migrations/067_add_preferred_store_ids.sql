-- Migration 067: add preferred_store_ids column to orders.
-- Supports the multi-store model: when a customer lists stores in the order
-- note, those stores are parsed and stored as pickup stop candidates.
-- The column is a uuid[] array. Nullable: orders without store notes keep NULL.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS preferred_store_ids uuid[] DEFAULT NULL;

-- Parse store identifiers (by name or slug) from an order note.
-- Returns the matching merchant ids, in the order they appear in the note.
CREATE OR REPLACE FUNCTION public.parse_preferred_stores(p_note text)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RETURN v_ids;
  END IF;

  SELECT ARRAY_AGG(m.id ORDER BY m.id) INTO v_ids
  FROM unnest(string_to_array(p_note, ',')) AS v_token
  JOIN public.merchants m
    ON lower(trim(v_token)) = lower(m.name)
    OR lower(trim(v_token)) = lower(m.slug)
  WHERE trim(v_token) <> '';

  RETURN v_ids;
END;
$$;

REVOKE ALL ON FUNCTION public.parse_preferred_stores(text) FROM PUBLIC, anon, authenticated;
