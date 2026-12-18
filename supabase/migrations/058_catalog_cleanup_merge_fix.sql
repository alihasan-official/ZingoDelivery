-- ============================================================================
-- Migration: 058_catalog_cleanup_merge_fix.sql
--
-- Makes catalog category merging safe when two source categories both have a
-- child with the same name (for example two supplier trees each containing an
-- "Insect Repellents" child that maps to a different main aisle).
--
-- The previous merge function reparented every non-source child straight onto
-- the keeper. If the keeper already had a same-named child, or two sources
-- contributed same-named children, the categories_parent_name_uidx unique
-- index aborted the whole cleanup.
--
-- 1. merge_catalog_category_node() moves one category (products, importer
--    links and children) into another. Duplicate sibling names are merged
--    into the existing sibling recursively instead of failing.
-- 2. merge_catalog_categories() keeps its admin guard and return shape, and
--    delegates each source merge to the helper.
--
-- Additive and idempotent. Run after 051.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Merge one category node into another, handling duplicate child names
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_catalog_category_node(
  p_source_id uuid,
  p_target_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_child record;
  v_conflict_id uuid;
  v_nested jsonb;
  v_changed integer := 0;
  v_moved_products integer := 0;
  v_moved_children integer := 0;
  v_deleted integer := 0;
BEGIN
  IF p_source_id IS NULL
    OR p_target_id IS NULL
    OR p_source_id = p_target_id
    OR NOT EXISTS (SELECT 1 FROM public.categories WHERE id = p_source_id)
    OR NOT EXISTS (SELECT 1 FROM public.categories WHERE id = p_target_id)
  THEN
    RETURN jsonb_build_object(
      'moved_products', 0,
      'moved_children', 0,
      'deleted_categories', 0
    );
  END IF;

  -- Never reparent a category into one of its own descendants.
  IF EXISTS (
    WITH RECURSIVE descendants AS (
      SELECT id
      FROM public.categories
      WHERE parent_id = p_source_id
      UNION ALL
      SELECT c.id
      FROM public.categories AS c
      JOIN descendants AS d ON c.parent_id = d.id
    )
    SELECT 1 FROM descendants WHERE id = p_target_id
  ) THEN
    RAISE EXCEPTION
      'Cannot merge a category into one of its own descendants'
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.products
  SET category_id = p_target_id
  WHERE category_id = p_source_id;
  GET DIAGNOSTICS v_moved_products = ROW_COUNT;

  UPDATE public.catalog_import_entries
  SET category_id = p_target_id
  WHERE category_id = p_source_id;

  UPDATE public.website_import_categories
  SET zingo_category_id = p_target_id
  WHERE zingo_category_id = p_source_id;

  UPDATE public.website_import_sources
  SET default_category_id = p_target_id
  WHERE default_category_id = p_source_id;

  FOR v_child IN
    SELECT id, name
    FROM public.categories
    WHERE parent_id = p_source_id
      AND id <> p_source_id
      AND id <> p_target_id
  LOOP
    SELECT id INTO v_conflict_id
    FROM public.categories
    WHERE parent_id = p_target_id
      AND id <> v_child.id
      AND id <> p_target_id
      AND lower(btrim(name)) = lower(btrim(v_child.name))
    ORDER BY created_at ASC, id ASC
    LIMIT 1;

    IF v_conflict_id IS NOT NULL THEN
      -- Same-named sibling already exists under the keeper: fold the
      -- duplicate child (and its own subtree) into that existing child.
      v_nested := public.merge_catalog_category_node(v_child.id, v_conflict_id);
      v_moved_products := v_moved_products + COALESCE((v_nested ->> 'moved_products')::integer, 0);
      v_moved_children := v_moved_children + COALESCE((v_nested ->> 'moved_children')::integer, 0);
      v_deleted := v_deleted + COALESCE((v_nested ->> 'deleted_categories')::integer, 0);
    ELSE
      UPDATE public.categories
      SET parent_id = p_target_id
      WHERE id = v_child.id;
      GET DIAGNOSTICS v_changed = ROW_COUNT;
      v_moved_children := v_moved_children + v_changed;
    END IF;
  END LOOP;

  DELETE FROM public.categories WHERE id = p_source_id;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  v_deleted := v_deleted + v_changed;

  RETURN jsonb_build_object(
    'moved_products', v_moved_products,
    'moved_children', v_moved_children,
    'deleted_categories', v_deleted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.merge_catalog_category_node(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Merge duplicate categories into one canonical aisle
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_catalog_categories(
  p_source_ids uuid[],
  p_target_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_source_ids uuid[];
  v_source uuid;
  v_result jsonb;
  v_moved_products integer := 0;
  v_moved_children integer := 0;
  v_deleted integer := 0;
  v_description text;
  v_image_url text;
  v_featured boolean := false;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_target_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.categories WHERE id = p_target_id
  ) THEN
    RAISE EXCEPTION 'The destination main category does not exist'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT source_id), ARRAY[]::uuid[])
  INTO v_source_ids
  FROM unnest(COALESCE(p_source_ids, ARRAY[]::uuid[])) AS source_id
  WHERE source_id IS NOT NULL
    AND source_id <> p_target_id
    AND EXISTS (SELECT 1 FROM public.categories WHERE id = source_id);

  IF cardinality(v_source_ids) = 0 THEN
    RETURN jsonb_build_object(
      'moved_products', 0,
      'moved_children', 0,
      'deleted_categories', 0
    );
  END IF;

  -- A target can never be inside a category that is about to be deleted.
  FOR v_source IN SELECT unnest(v_source_ids) LOOP
    IF EXISTS (
      WITH RECURSIVE ancestors AS (
        SELECT id, parent_id
        FROM public.categories
        WHERE id = p_target_id
        UNION ALL
        SELECT c.id, c.parent_id
        FROM public.categories AS c
        JOIN ancestors AS a ON c.id = a.parent_id
      )
      SELECT 1 FROM ancestors WHERE id = v_source
    ) THEN
      RAISE EXCEPTION
        'Cannot merge a category into one of its own descendants'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  -- Keep the first useful description/image and any featured flag.
  SELECT
    (array_agg(description ORDER BY (description IS NULL), id))[1],
    (array_agg(image_url ORDER BY (image_url IS NULL), id))[1],
    bool_or(is_featured)
  INTO v_description, v_image_url, v_featured
  FROM public.categories
  WHERE id = ANY(v_source_ids);

  UPDATE public.categories
  SET
    description = COALESCE(description, v_description),
    image_url = COALESCE(image_url, v_image_url),
    is_featured = is_featured OR COALESCE(v_featured, false)
  WHERE id = p_target_id;

  FOR v_source IN SELECT unnest(v_source_ids) LOOP
    v_result := public.merge_catalog_category_node(v_source, p_target_id);
    v_moved_products := v_moved_products + COALESCE((v_result ->> 'moved_products')::integer, 0);
    v_moved_children := v_moved_children + COALESCE((v_result ->> 'moved_children')::integer, 0);
    v_deleted := v_deleted + COALESCE((v_result ->> 'deleted_categories')::integer, 0);
  END LOOP;

  RETURN jsonb_build_object(
    'moved_products', v_moved_products,
    'moved_children', v_moved_children,
    'deleted_categories', v_deleted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.merge_catalog_categories(uuid[], uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_catalog_categories(uuid[], uuid)
  TO authenticated, service_role;

ANALYZE public.categories;
ANALYZE public.products;
