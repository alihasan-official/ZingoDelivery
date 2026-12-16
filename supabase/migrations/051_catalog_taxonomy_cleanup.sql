-- ============================================================================
-- Migration: 051_catalog_taxonomy_cleanup.sql
--
-- Gives the catalogue one curated main-category taxonomy, and makes it safe to
-- collapse supplier sprawl without losing products, stock or order history.
--
-- 1. categories.taxonomy_key marks the canonical main aisle. A partial unique
--    index guarantees at most one "beverages", one "snacks", etc.
-- 2. ensure_main_category() creates/adopts one clean root per main aisle.
-- 3. merge_catalog_categories() moves products, children and importer links
--    from a duplicate category into the main aisle, then deletes the duplicate.
-- 4. archive_duplicate_products() hides duplicate product rows from the
--    storefront (`discontinued` + merged_into_product_id) instead of deleting
--    them. Inventory rows and order history stay intact.
-- 5. catalog_cleanup_runs keeps an audit trail of every automatic cleanup.
--
-- Additive and idempotent. Run after 050.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Canonical taxonomy marker
-- ---------------------------------------------------------------------------
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS taxonomy_key text;

CREATE UNIQUE INDEX IF NOT EXISTS categories_taxonomy_key_uidx
  ON public.categories (taxonomy_key)
  WHERE taxonomy_key IS NOT NULL;

COMMENT ON COLUMN public.categories.taxonomy_key IS
  'Curated main-aisle key from lib/catalog/taxonomy.ts. At most one category per key.';

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS merged_into_product_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_merged_into_product_id_fkey'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_merged_into_product_id_fkey
      FOREIGN KEY (merged_into_product_id)
      REFERENCES public.products (id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_merged_into
  ON public.products (merged_into_product_id)
  WHERE merged_into_product_id IS NOT NULL;

COMMENT ON COLUMN public.products.merged_into_product_id IS
  'Duplicate product archived into this canonical product. Null for normal products.';

-- ---------------------------------------------------------------------------
-- 2. Cleanup audit log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.catalog_cleanup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  mode text NOT NULL DEFAULT 'full'
    CONSTRAINT catalog_cleanup_runs_mode_check CHECK (
      mode IN ('full', 'categories', 'products')
    ),
  summary jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT catalog_cleanup_runs_summary_object_check
    CHECK (jsonb_typeof(summary) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalog_cleanup_runs_created
  ON public.catalog_cleanup_runs (created_at DESC);

ALTER TABLE public.catalog_cleanup_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalog_cleanup_runs_admin_all
  ON public.catalog_cleanup_runs;
CREATE POLICY catalog_cleanup_runs_admin_all
  ON public.catalog_cleanup_runs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.catalog_cleanup_runs
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Create or adopt one canonical main category
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_main_category(
  p_key text,
  p_name text,
  p_description text,
  p_sort_order integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_slug text;
  v_base text;
  v_name text;
  v_description text;
  v_attempt integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  v_name := left(btrim(COALESCE(p_name, '')), 60);
  IF btrim(COALESCE(p_key, '')) = '' OR char_length(v_name) < 2 THEN
    RAISE EXCEPTION 'A main category needs a key and a name'
      USING ERRCODE = '22023';
  END IF;

  v_description := NULLIF(left(btrim(COALESCE(p_description, '')), 1000), '');

  -- Already created/adopted by a previous cleanup or import.
  SELECT id INTO v_id
  FROM public.categories
  WHERE taxonomy_key = btrim(p_key)
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  -- Adopt an existing top-level category with the exact canonical name.
  SELECT id INTO v_id
  FROM public.categories
  WHERE parent_id IS NULL
    AND lower(btrim(name)) = lower(v_name)
  ORDER BY sort_order ASC, name ASC
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    UPDATE public.categories
    SET
      taxonomy_key = btrim(p_key),
      is_active = true,
      sort_order = least(greatest(COALESCE(p_sort_order, 0), 0), 1000000)
    WHERE id = v_id;
    RETURN v_id;
  END IF;

  v_base := left(
    btrim(
      regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g'),
      '-'
    ),
    60
  );
  IF v_base = '' THEN
    v_base := 'category';
  END IF;

  v_slug := v_base;
  FOR v_attempt IN 1..30 LOOP
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.categories WHERE slug = v_slug
    );
    v_slug := v_base || '-' || substr(md5(random()::text), 1, 5);
  END LOOP;

  INSERT INTO public.categories (
    name,
    slug,
    parent_id,
    description,
    is_active,
    is_featured,
    sort_order,
    taxonomy_key
  )
  VALUES (
    v_name,
    v_slug,
    NULL,
    v_description,
    true,
    false,
    least(greatest(COALESCE(p_sort_order, 0), 0), 1000000),
    btrim(p_key)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- Adopt an existing root as a main aisle. Keeping the existing row preserves
-- its id and slug, so product links and importer mappings do not break.
CREATE OR REPLACE FUNCTION public.adopt_main_category(
  p_category_id uuid,
  p_key text,
  p_name text,
  p_description text,
  p_sort_order integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing uuid;
  v_name text;
  v_description text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_category_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.categories WHERE id = p_category_id
  ) THEN
    RAISE EXCEPTION 'The category to adopt does not exist'
      USING ERRCODE = 'P0002';
  END IF;

  v_name := left(btrim(COALESCE(p_name, '')), 60);
  IF btrim(COALESCE(p_key, '')) = '' OR char_length(v_name) < 2 THEN
    RAISE EXCEPTION 'A main category needs a key and a name'
      USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_existing
  FROM public.categories
  WHERE taxonomy_key = btrim(p_key)
    AND id <> p_category_id
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  -- A different root already owns the canonical name. Let ensure_main_category
  -- adopt that one instead; the caller will merge this row into it.
  IF EXISTS (
    SELECT 1
    FROM public.categories
    WHERE id <> p_category_id
      AND parent_id IS NULL
      AND lower(btrim(name)) = lower(v_name)
  ) THEN
    RETURN public.ensure_main_category(
      p_key, v_name, p_description, p_sort_order
    );
  END IF;

  v_description := NULLIF(left(btrim(COALESCE(p_description, '')), 1000), '');

  UPDATE public.categories
  SET
    name = v_name,
    parent_id = NULL,
    description = COALESCE(description, v_description),
    is_active = true,
    sort_order = least(greatest(COALESCE(p_sort_order, 0), 0), 1000000),
    taxonomy_key = btrim(p_key)
  WHERE id = p_category_id;

  RETURN p_category_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Merge duplicate categories into one canonical aisle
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

  UPDATE public.products
  SET category_id = p_target_id
  WHERE category_id = ANY(v_source_ids);
  GET DIAGNOSTICS v_moved_products = ROW_COUNT;

  UPDATE public.categories
  SET parent_id = p_target_id
  WHERE parent_id = ANY(v_source_ids)
    AND id <> p_target_id
    AND id <> ALL(v_source_ids);
  GET DIAGNOSTICS v_moved_children = ROW_COUNT;

  UPDATE public.catalog_import_entries
  SET category_id = p_target_id
  WHERE category_id = ANY(v_source_ids);

  UPDATE public.website_import_categories
  SET zingo_category_id = p_target_id
  WHERE zingo_category_id = ANY(v_source_ids);

  UPDATE public.website_import_sources
  SET default_category_id = p_target_id
  WHERE default_category_id = ANY(v_source_ids);

  DELETE FROM public.categories
  WHERE id = ANY(v_source_ids);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'moved_products', v_moved_products,
    'moved_children', v_moved_children,
    'deleted_categories', v_deleted
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Archive duplicate products without deleting history or stock
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_duplicate_products(
  p_keep_id uuid,
  p_drop_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_drop_ids uuid[];
  v_archived integer := 0;
  v_description text;
  v_image_url text;
  v_brand text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_keep_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.products WHERE id = p_keep_id
  ) THEN
    RAISE EXCEPTION 'The canonical product does not exist'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT drop_id), ARRAY[]::uuid[])
  INTO v_drop_ids
  FROM unnest(COALESCE(p_drop_ids, ARRAY[]::uuid[])) AS drop_id
  WHERE drop_id IS NOT NULL
    AND drop_id <> p_keep_id
    AND EXISTS (SELECT 1 FROM public.products WHERE id = drop_id);

  IF cardinality(v_drop_ids) = 0 THEN
    RETURN jsonb_build_object('archived_products', 0);
  END IF;

  -- Fill gaps on the keeper from the duplicates, never overwrite its data.
  SELECT
    (array_agg(description ORDER BY (description IS NULL), id))[1],
    (array_agg(image_url ORDER BY (image_url IS NULL), id))[1],
    (array_agg(brand ORDER BY (brand IS NULL), id))[1]
  INTO v_description, v_image_url, v_brand
  FROM public.products
  WHERE id = ANY(v_drop_ids);

  UPDATE public.products
  SET
    description = COALESCE(description, v_description),
    image_url = COALESCE(image_url, v_image_url),
    brand = COALESCE(brand, v_brand)
  WHERE id = p_keep_id;

  -- Carry saved items, gallery photos and importer links to the keeper.
  INSERT INTO public.product_favorites (user_id, product_id)
  SELECT user_id, p_keep_id
  FROM public.product_favorites
  WHERE product_id = ANY(v_drop_ids)
  ON CONFLICT (user_id, product_id) DO NOTHING;

  INSERT INTO public.product_gallery_images (
    product_id, image_url, source_url, alt, sort_order, is_primary
  )
  SELECT
    p_keep_id, image_url, source_url, alt,
    COALESCE(sort_order, 0), false
  FROM public.product_gallery_images
  WHERE product_id = ANY(v_drop_ids)
  ON CONFLICT (product_id, image_url) DO NOTHING;

  INSERT INTO public.product_attributes (
    product_id, name, value, sort_order
  )
  SELECT
    p_keep_id, name, value, COALESCE(sort_order, 0)
  FROM public.product_attributes
  WHERE product_id = ANY(v_drop_ids)
  ON CONFLICT (product_id, name, value) DO NOTHING;

  UPDATE public.product_variants
  SET product_id = p_keep_id
  WHERE product_id = ANY(v_drop_ids);

  UPDATE public.website_import_product_links
  SET product_id = p_keep_id
  WHERE product_id = ANY(v_drop_ids);

  UPDATE public.products
  SET
    status = 'discontinued',
    merged_into_product_id = p_keep_id
  WHERE id = ANY(v_drop_ids);
  GET DIAGNOSTICS v_archived = ROW_COUNT;

  RETURN jsonb_build_object('archived_products', v_archived);
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_main_category(text, text, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_main_category(text, text, text, integer)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.adopt_main_category(uuid, text, text, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adopt_main_category(uuid, text, text, text, integer)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.merge_catalog_categories(uuid[], uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_catalog_categories(uuid[], uuid)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.archive_duplicate_products(uuid, uuid[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_duplicate_products(uuid, uuid[])
  TO authenticated, service_role;

ANALYZE public.categories;
ANALYZE public.products;
