-- ============================================================================
-- ZingoDelivery v3.0 — Advanced catalog management (migration 041)
--
-- Additive upgrade that powers:
--   * Unlimited nested categories (self-referencing parent_id + cycle guard)
--   * Category images, descriptions, featured flags and display order
--   * ZIP import batches / per-image entries with persistent progress
--   * Import-created draft products with tags and image fingerprints
--   * Admin-managed storefront banners and homepage sections
--
-- Safety:
--   * Every statement is additive or replaces a view/function/policy.
--   * Existing product rows, IDs, prices, orders and stock are untouched.
--   * Category deletion stays RESTRICTed while children or products exist.
--   * Import RPCs are SECURITY DEFINER and verify public.is_admin().
--   * All new tables have RLS enabled; customers only see active storefront
--     rows, and only admins can touch import batches or draft products.
--
-- Run after 040. Idempotent.
-- ============================================================================

-- ============================================================================
-- 1. CATEGORY HIERARCHY & PRESENTATION COLUMNS
-- ============================================================================

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS parent_id uuid,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Existing installs have globally-unique category names. Nested categories
-- need names to be unique among siblings so "Snacks" can exist under both
-- "Beverages" and "Groceries". Slugs stay globally unique for storefront URLs.
DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
    FROM pg_constraint AS c
    JOIN pg_class AS t ON t.oid = c.conrelid
    JOIN pg_namespace AS n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'categories'
      AND c.contype = 'u'
      AND pg_get_constraintdef(c.oid) LIKE 'UNIQUE (name)%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.categories DROP CONSTRAINT %I',
      v_constraint.conname
    );
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'categories_parent_id_fkey'
      AND conrelid = 'public.categories'::regclass
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_parent_id_fkey
      FOREIGN KEY (parent_id) REFERENCES public.categories (id)
      ON DELETE RESTRICT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS categories_parent_name_uidx
  ON public.categories (
    COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(name)
  );

CREATE INDEX IF NOT EXISTS idx_categories_parent
  ON public.categories (parent_id);

CREATE INDEX IF NOT EXISTS idx_categories_featured
  ON public.categories (sort_order, name)
  WHERE is_featured;

-- Cycle guard: a category may never be its own ancestor. Runs for both
-- inserts and parent moves, in addition to the application-level check.
CREATE OR REPLACE FUNCTION public.prevent_category_cycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current uuid := NEW.parent_id;
  v_next uuid;
  v_depth integer := 0;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'A category cannot be its own parent'
      USING ERRCODE = '23514';
  END IF;

  WHILE v_current IS NOT NULL LOOP
    v_depth := v_depth + 1;

    IF v_depth > 100 THEN
      RAISE EXCEPTION 'Category hierarchy is too deep or contains a cycle'
        USING ERRCODE = '23514';
    END IF;

    IF v_current = NEW.id THEN
      RAISE EXCEPTION 'Moving this category would create a circular hierarchy'
        USING ERRCODE = '23514';
    END IF;

    SELECT parent_id INTO v_next
    FROM public.categories
    WHERE id = v_current;

    IF NOT FOUND THEN
      EXIT;
    END IF;

    v_current := v_next;
  END WHILE;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS categories_prevent_cycle ON public.categories;
CREATE TRIGGER categories_prevent_cycle
  BEFORE INSERT OR UPDATE OF parent_id ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_category_cycle();

DROP TRIGGER IF EXISTS categories_touch_updated_at ON public.categories;
CREATE TRIGGER categories_touch_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- 2. PRODUCT EXTENSIONS FOR IMPORTED DRAFTS
-- ============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS brand text,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS image_sha256 text,
  ADD COLUMN IF NOT EXISTS import_batch_id uuid;

CREATE INDEX IF NOT EXISTS idx_products_image_sha256
  ON public.products (image_sha256)
  WHERE image_sha256 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_products_import_batch
  ON public.products (import_batch_id)
  WHERE import_batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_products_tags
  ON public.products USING gin (tags);

CREATE INDEX IF NOT EXISTS idx_products_status_category
  ON public.products (status, category_id);

-- ============================================================================
-- 3. ZIP IMPORT BATCHES & ENTRIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.catalog_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  archive_name text NOT NULL,
  archive_path text NOT NULL,
  archive_size bigint NOT NULL DEFAULT 0
    CONSTRAINT catalog_import_batches_archive_size_check CHECK (archive_size >= 0),
  archive_sha256 text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'mapping'
    CONSTRAINT catalog_import_batches_status_check CHECK (
      status IN (
        'mapping', 'queued', 'processing', 'review',
        'completed', 'failed', 'cancelled'
      )
    ),
  source_category_name text NOT NULL,
  ai_enabled boolean NOT NULL DEFAULT false,
  total_entries integer NOT NULL DEFAULT 0
    CONSTRAINT catalog_import_batches_total_check CHECK (total_entries >= 0),
  processed_images integer NOT NULL DEFAULT 0
    CONSTRAINT catalog_import_batches_processed_check CHECK (processed_images >= 0),
  failed_images integer NOT NULL DEFAULT 0
    CONSTRAINT catalog_import_batches_failed_check CHECK (failed_images >= 0),
  duplicate_images integer NOT NULL DEFAULT 0
    CONSTRAINT catalog_import_batches_duplicates_check CHECK (duplicate_images >= 0),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_catalog_import_batches_created
  ON public.catalog_import_batches (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_catalog_import_batches_status
  ON public.catalog_import_batches (status, created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_import_batch_id_fkey'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_import_batch_id_fkey
      FOREIGN KEY (import_batch_id)
      REFERENCES public.catalog_import_batches (id)
      ON DELETE SET NULL;
  END IF;
END $$;

DROP TRIGGER IF EXISTS catalog_import_batches_touch_updated_at
  ON public.catalog_import_batches;
CREATE TRIGGER catalog_import_batches_touch_updated_at
  BEFORE UPDATE ON public.catalog_import_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.catalog_import_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL
    REFERENCES public.catalog_import_batches (id) ON DELETE CASCADE,
  file_path text NOT NULL,
  zip_entry_path text NOT NULL,
  file_name text NOT NULL,
  category_path text NOT NULL,
  category_id uuid REFERENCES public.categories (id) ON DELETE SET NULL,
  file_size integer NOT NULL DEFAULT 0
    CONSTRAINT catalog_import_entries_file_size_check CHECK (file_size >= 0),
  mime_type text,
  image_width integer,
  image_height integer,
  source_sha256 text,
  public_url text,
  product_id uuid REFERENCES public.products (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT catalog_import_entries_status_check CHECK (
      status IN (
        'pending', 'processing', 'draft_ready',
        'duplicate', 'failed', 'skipped'
      )
    ),
  attempts integer NOT NULL DEFAULT 0
    CONSTRAINT catalog_import_entries_attempts_check CHECK (attempts >= 0),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  CONSTRAINT catalog_import_entries_batch_path_key UNIQUE (batch_id, file_path)
);

CREATE INDEX IF NOT EXISTS idx_catalog_import_entries_batch_status
  ON public.catalog_import_entries (batch_id, status, file_path);

CREATE INDEX IF NOT EXISTS idx_catalog_import_entries_hash
  ON public.catalog_import_entries (source_sha256)
  WHERE source_sha256 IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS catalog_import_entries_one_product_uidx
  ON public.catalog_import_entries (product_id)
  WHERE product_id IS NOT NULL;

DROP TRIGGER IF EXISTS catalog_import_entries_touch_updated_at
  ON public.catalog_import_entries;
CREATE TRIGGER catalog_import_entries_touch_updated_at
  BEFORE UPDATE ON public.catalog_import_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE SEQUENCE IF NOT EXISTS public.catalog_import_sku_seq
  START WITH 1001
  INCREMENT BY 1;

-- ============================================================================
-- 4. STOREFRONT CONTROL (BANNERS & HOME SECTIONS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.storefront_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subtitle text,
  cta_label text,
  image_url text NOT NULL,
  link_url text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT storefront_banners_window_check CHECK (
    ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at
  )
);

CREATE INDEX IF NOT EXISTS idx_storefront_banners_active
  ON public.storefront_banners (is_active, sort_order, created_at DESC);

DROP TRIGGER IF EXISTS storefront_banners_touch_updated_at
  ON public.storefront_banners;
CREATE TRIGGER storefront_banners_touch_updated_at
  BEFORE UPDATE ON public.storefront_banners
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.storefront_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_key text NOT NULL UNIQUE,
  title text NOT NULL,
  subtitle text,
  section_type text NOT NULL
    CONSTRAINT storefront_sections_type_check CHECK (
      section_type IN (
        'banner_carousel', 'featured_categories',
        'category_grid', 'product_rail'
      )
    ),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_storefront_sections_order
  ON public.storefront_sections (is_active, sort_order);

DROP TRIGGER IF EXISTS storefront_sections_touch_updated_at
  ON public.storefront_sections;
CREATE TRIGGER storefront_sections_touch_updated_at
  BEFORE UPDATE ON public.storefront_sections
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

INSERT INTO public.storefront_sections (
  section_key, title, subtitle, section_type, sort_order, is_active
)
VALUES
  ('promotions', 'Promotions', NULL, 'banner_carousel', 10, true),
  ('featured-categories', 'Featured aisles', NULL, 'featured_categories', 20, true),
  ('shop-by-category', 'Shop by category', NULL, 'category_grid', 30, true),
  ('popular-products', 'Popular products', NULL, 'product_rail', 40, true)
ON CONFLICT (section_key) DO NOTHING;

-- ============================================================================
-- 5. ROW LEVEL SECURITY
-- ============================================================================

ALTER TABLE public.catalog_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_import_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_sections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalog_import_batches_admin_all
  ON public.catalog_import_batches;
CREATE POLICY catalog_import_batches_admin_all
  ON public.catalog_import_batches
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS catalog_import_entries_admin_all
  ON public.catalog_import_entries;
CREATE POLICY catalog_import_entries_admin_all
  ON public.catalog_import_entries
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS storefront_sections_select_active
  ON public.storefront_sections;
CREATE POLICY storefront_sections_select_active
  ON public.storefront_sections
  FOR SELECT TO anon, authenticated
  USING (is_active);

DROP POLICY IF EXISTS storefront_sections_admin_all
  ON public.storefront_sections;
CREATE POLICY storefront_sections_admin_all
  ON public.storefront_sections
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS storefront_banners_select_active
  ON public.storefront_banners;
CREATE POLICY storefront_banners_select_active
  ON public.storefront_banners
  FOR SELECT TO anon, authenticated
  USING (
    is_active
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at > now())
  );

DROP POLICY IF EXISTS storefront_banners_admin_all
  ON public.storefront_banners;
CREATE POLICY storefront_banners_admin_all
  ON public.storefront_banners
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 6. STORAGE BUCKET FOR UPLOADED ZIP ARCHIVES (PRIVATE)
-- ============================================================================

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'catalog-imports',
  'catalog-imports',
  false,
  157286400,
  ARRAY[
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS catalog_imports_admin_read ON storage.objects;
CREATE POLICY catalog_imports_admin_read ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'catalog-imports' AND public.is_admin());

DROP POLICY IF EXISTS catalog_imports_admin_insert ON storage.objects;
CREATE POLICY catalog_imports_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'catalog-imports' AND public.is_admin());

DROP POLICY IF EXISTS catalog_imports_admin_update ON storage.objects;
CREATE POLICY catalog_imports_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'catalog-imports' AND public.is_admin())
  WITH CHECK (bucket_id = 'catalog-imports' AND public.is_admin());

DROP POLICY IF EXISTS catalog_imports_admin_delete ON storage.objects;
CREATE POLICY catalog_imports_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'catalog-imports' AND public.is_admin());

-- Imported photos are uploaded from the server without browser-side
-- compression, and the importer accepts originals up to 12 MB. Raise the
-- existing public bucket's per-object limit so valid imports are not rejected
-- by a smaller bucket cap; admin-only storage policies still guard writes.
UPDATE storage.buckets
SET file_size_limit = 15728640
WHERE id = 'product-images';

-- ============================================================================
-- 7. STOREFRONT CATEGORY COUNT HELPER
--    Aggregated only; no supplier or cost data. Anyone may read counts.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_storefront_category_counts()
RETURNS TABLE (category_id uuid, product_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p.category_id,
    COUNT(*)::bigint AS product_count
  FROM public.public_products_view AS p
  WHERE p.category_id IS NOT NULL
  GROUP BY p.category_id;
$$;

REVOKE ALL ON FUNCTION public.get_storefront_category_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_storefront_category_counts()
  TO anon, authenticated;

-- Admin-only aggregate for category management. Never exposes product rows,
-- cost or stock; only how many products sit directly in each category.
CREATE OR REPLACE FUNCTION public.get_admin_category_product_counts()
RETURNS TABLE (category_id uuid, product_count bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    p.category_id,
    COUNT(*)::bigint AS product_count
  FROM public.products AS p
  WHERE p.category_id IS NOT NULL
  GROUP BY p.category_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_category_product_counts()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_category_product_counts()
  TO authenticated;

-- ============================================================================
-- 8. IMPORT WORKER RPCS
-- ============================================================================

-- Atomically claim a small chunk of work. Stale "processing" rows are
-- reclaimed after two minutes so a crashed request resumes instead of
-- stranding a batch forever. FOR UPDATE SKIP LOCKED keeps concurrent admin
-- tabs from processing the same image.
CREATE OR REPLACE FUNCTION public.claim_catalog_import_entries(
  p_batch_id uuid,
  p_limit integer DEFAULT 8,
  p_max_attempts integer DEFAULT 3
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 50);
  v_max_attempts integer := least(greatest(coalesce(p_max_attempts, 3), 1), 10);
  v_result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  WITH picked AS (
    SELECT e.id
    FROM public.catalog_import_entries AS e
    JOIN public.catalog_import_batches AS b ON b.id = e.batch_id
    WHERE e.batch_id = p_batch_id
      AND b.status = 'processing'
      AND e.status IN ('pending', 'failed', 'processing')
      AND e.attempts < v_max_attempts
      AND (
        e.status <> 'processing'
        OR e.updated_at < now() - interval '2 minutes'
      )
    ORDER BY e.file_path
    LIMIT v_limit
    FOR UPDATE OF e SKIP LOCKED
  ),
  updated AS (
    UPDATE public.catalog_import_entries AS e
    SET
      status = 'processing',
      attempts = e.attempts + 1,
      error = NULL,
      updated_at = now()
    FROM picked
    WHERE e.id = picked.id
    RETURNING
      e.id,
      e.batch_id,
      e.file_path,
      e.zip_entry_path,
      e.file_name,
      e.category_path,
      e.category_id,
      e.file_size,
      e.mime_type,
      e.attempts
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', updated.id,
        'batch_id', updated.batch_id,
        'file_path', updated.file_path,
        'zip_entry_path', updated.zip_entry_path,
        'file_name', updated.file_name,
        'category_path', updated.category_path,
        'category_id', updated.category_id,
        'file_size', updated.file_size,
        'mime_type', updated.mime_type,
        'attempts', updated.attempts
      )
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM updated;

  RETURN v_result;
END;
$$;

-- Recompute persistent progress counters from the entries table. Called after
-- every chunk so progress survives reloads and multiple worker calls.
CREATE OR REPLACE FUNCTION public.refresh_catalog_import_batch(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_stats record;
  v_batch public.catalog_import_batches;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT
    COUNT(*) AS total,
    COUNT(*) FILTER (WHERE status IN ('pending', 'processing')) AS open_count,
    COUNT(*) FILTER (WHERE status = 'draft_ready') AS draft_count,
    COUNT(*) FILTER (WHERE status = 'duplicate') AS duplicate_count,
    COUNT(*) FILTER (WHERE status = 'failed') AS failed_count,
    COUNT(*) FILTER (WHERE status = 'skipped') AS skipped_count
  INTO v_stats
  FROM public.catalog_import_entries
  WHERE batch_id = p_batch_id;

  UPDATE public.catalog_import_batches
  SET
    total_entries = v_stats.total,
    processed_images =
      v_stats.draft_count + v_stats.duplicate_count
      + v_stats.failed_count + v_stats.skipped_count,
    failed_images = v_stats.failed_count,
    duplicate_images = v_stats.duplicate_count,
    status = CASE
      WHEN status = 'cancelled' THEN 'cancelled'
      WHEN status = 'failed' THEN 'failed'
      WHEN v_stats.open_count > 0 THEN 'processing'
      ELSE 'review'
    END,
    completed_at = CASE
      WHEN v_stats.open_count > 0 THEN NULL
      ELSE COALESCE(completed_at, now())
    END,
    updated_at = now()
  WHERE id = p_batch_id
  RETURNING * INTO v_batch;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import batch not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'batch_id', v_batch.id,
    'status', v_batch.status,
    'total_entries', v_batch.total_entries,
    'processed_images', v_batch.processed_images,
    'failed_images', v_batch.failed_images,
    'duplicate_images', v_batch.duplicate_images,
    'draft_count', v_stats.draft_count,
    'skipped_count', v_stats.skipped_count
  );
END;
$$;

-- Mark one image complete/deduplicated/failed and refresh batch counters.
CREATE OR REPLACE FUNCTION public.fail_catalog_import_entry(
  p_entry_id uuid,
  p_status text,
  p_error text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_batch_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('failed', 'duplicate', 'skipped') THEN
    RAISE EXCEPTION 'Invalid import entry failure status'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.catalog_import_entries
  SET
    status = p_status,
    error = left(coalesce(p_error, 'Unknown import error'), 1000),
    processed_at = now(),
    updated_at = now()
  WHERE id = p_entry_id
  RETURNING batch_id INTO v_batch_id;

  IF v_batch_id IS NULL THEN
    RAISE EXCEPTION 'Import entry not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN public.refresh_catalog_import_batch(v_batch_id);
END;
$$;

-- Create one draft product for one imported image. Idempotent: an entry can
-- only ever own one product. The advisory lock serializes duplicate-hash
-- checks so two concurrent workers cannot both create the same image.
CREATE OR REPLACE FUNCTION public.create_catalog_import_draft(
  p_entry_id uuid,
  p_name text,
  p_category_id uuid,
  p_image_url text,
  p_image_sha256 text,
  p_brand text,
  p_description text,
  p_tags text[],
  p_sku_prefix text,
  p_unit_label text DEFAULT '1 pc'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_entry public.catalog_import_entries;
  v_existing_id uuid;
  v_product_id uuid;
  v_slug text;
  v_base text;
  v_sku text;
  v_prefix text;
  v_seq bigint;
  v_tags text[];
  v_unit text;
  v_attempt integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_entry
  FROM public.catalog_import_entries
  WHERE id = p_entry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import entry not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_entry.product_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'status', 'exists',
      'product_id', v_entry.product_id
    );
  END IF;

  IF p_category_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.categories WHERE id = p_category_id
  ) THEN
    RAISE EXCEPTION 'Choose a valid category for this product'
      USING ERRCODE = '22023';
  END IF;

  IF p_image_url IS NULL OR p_image_url !~ '^https?://' THEN
    RAISE EXCEPTION 'Product image upload did not produce a public URL'
      USING ERRCODE = '22023';
  END IF;

  IF p_image_sha256 IS NULL OR p_image_sha256 !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid image fingerprint'
      USING ERRCODE = '22023';
  END IF;

  -- Serialize duplicate detection per image hash.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_image_sha256, 0));

  SELECT id INTO v_existing_id
  FROM public.products
  WHERE image_sha256 = p_image_sha256
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.catalog_import_entries
    SET
      status = 'duplicate',
      source_sha256 = p_image_sha256,
      public_url = p_image_url,
      error = 'This photo already exists in the catalog. Duplicate skipped.',
      processed_at = now(),
      updated_at = now()
    WHERE id = p_entry_id;

    PERFORM public.refresh_catalog_import_batch(v_entry.batch_id);

    RETURN jsonb_build_object(
      'status', 'duplicate',
      'product_id', v_existing_id
    );
  END IF;

  p_name := btrim(COALESCE(p_name, ''));
  IF char_length(p_name) < 2 THEN
    RAISE EXCEPTION 'Product name must be at least 2 characters'
      USING ERRCODE = '22023';
  END IF;
  p_name := left(p_name, 160);

  v_unit := btrim(COALESCE(p_unit_label, '1 pc'));
  IF char_length(v_unit) < 1 OR char_length(v_unit) > 40 THEN
    v_unit := '1 pc';
  END IF;

  v_base := left(
    btrim(
      regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'),
      '-'
    ),
    60
  );
  IF v_base = '' THEN
    v_base := 'product';
  END IF;

  v_slug := v_base;
  FOR v_attempt IN 1..20 LOOP
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.products WHERE slug = v_slug
    );
    v_slug := v_base || '-' || substr(md5(random()::text), 1, 5);
  END LOOP;

  v_prefix := upper(
    regexp_replace(COALESCE(p_sku_prefix, 'GEN'), '[^A-Za-z0-9]', '', 'g')
  );
  v_prefix := left(v_prefix, 4);
  IF v_prefix = '' THEN
    v_prefix := 'GEN';
  END IF;

  v_sku := NULL;
  FOR v_attempt IN 1..20 LOOP
    v_seq := nextval('public.catalog_import_sku_seq');
    v_sku := 'ZNG-' || v_prefix || '-' || lpad(v_seq::text, 6, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.products WHERE sku = v_sku
    );
    v_sku := NULL;
  END LOOP;

  IF v_sku IS NULL THEN
    RAISE EXCEPTION 'Could not allocate a unique SKU';
  END IF;

  v_tags := ARRAY(
    SELECT DISTINCT left(lower(btrim(tag)), 40)
    FROM unnest(COALESCE(p_tags, ARRAY[]::text[])) AS tag
    WHERE btrim(tag) <> ''
    LIMIT 12
  );

  INSERT INTO public.products (
    sku,
    name,
    slug,
    description,
    category_id,
    image_url,
    unit_label,
    selling_price,
    status,
    low_stock_threshold,
    brand,
    tags,
    image_sha256,
    import_batch_id
  )
  VALUES (
    v_sku,
    p_name,
    v_slug,
    NULLIF(left(coalesce(p_description, ''), 4000), ''),
    p_category_id,
    p_image_url,
    v_unit,
    0,
    'draft',
    5,
    NULLIF(left(coalesce(p_brand, ''), 120), ''),
    v_tags,
    p_image_sha256,
    v_entry.batch_id
  )
  RETURNING id INTO v_product_id;

  UPDATE public.catalog_import_entries
  SET
    status = 'draft_ready',
    category_id = p_category_id,
    source_sha256 = p_image_sha256,
    public_url = p_image_url,
    product_id = v_product_id,
    error = NULL,
    processed_at = now(),
    updated_at = now()
  WHERE id = p_entry_id;

  PERFORM public.refresh_catalog_import_batch(v_entry.batch_id);

  RETURN jsonb_build_object(
    'status', 'created',
    'product_id', v_product_id,
    'slug', v_slug,
    'sku', v_sku
  );
END;
$$;

-- Admin-only retry: reset failed entries so the next worker pass can resume.
CREATE OR REPLACE FUNCTION public.retry_failed_catalog_import_entries(
  p_batch_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reset integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.catalog_import_entries
  SET
    status = 'pending',
    attempts = 0,
    error = NULL,
    updated_at = now()
  WHERE batch_id = p_batch_id
    AND status IN ('failed', 'processing');

  GET DIAGNOSTICS v_reset = ROW_COUNT;

  UPDATE public.catalog_import_batches
  SET
    status = 'processing',
    error = NULL,
    completed_at = NULL,
    updated_at = now()
  WHERE id = p_batch_id;

  PERFORM public.refresh_catalog_import_batch(p_batch_id);

  RETURN jsonb_build_object('reset_entries', v_reset);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_catalog_import_entries(uuid, integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_catalog_import_entries(uuid, integer, integer)
  TO authenticated;

REVOKE ALL ON FUNCTION public.refresh_catalog_import_batch(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_catalog_import_batch(uuid)
  TO authenticated;

REVOKE ALL ON FUNCTION public.fail_catalog_import_entry(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fail_catalog_import_entry(uuid, text, text)
  TO authenticated;

REVOKE ALL ON FUNCTION public.create_catalog_import_draft(
  uuid, text, uuid, text, text, text, text, text[], text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_catalog_import_draft(
  uuid, text, uuid, text, text, text, text, text[], text, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.retry_failed_catalog_import_entries(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retry_failed_catalog_import_entries(uuid)
  TO authenticated;

REVOKE ALL ON SEQUENCE public.catalog_import_sku_seq FROM PUBLIC;

-- ============================================================================
-- 9. TABLE PRIVILEGES (RLS REMAINS THE ROW-LEVEL BOUNDARY)
-- ============================================================================

GRANT SELECT ON public.storefront_banners, public.storefront_sections
  TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.storefront_banners,
  public.storefront_sections,
  public.catalog_import_batches,
  public.catalog_import_entries
TO authenticated;

-- ============================================================================
-- 10. STOREFRONT PRODUCT VIEW (unchanged columns, recreated for definiteness)
-- ============================================================================

CREATE OR REPLACE VIEW public.public_products_view AS
SELECT
  p.id,
  p.sku,
  p.name,
  p.slug,
  p.description,
  p.category_id,
  c.name AS category_name,
  c.slug AS category_slug,
  p.image_url,
  p.unit_label,
  p.selling_price,
  CASE
    WHEN GREATEST(
      COALESCE(SUM(s.stock_qty - s.reserved_qty), 0),
      0
    ) <= 0 THEN 'out_of_stock'
    ELSE 'published'
  END AS status,
  p.low_stock_threshold,
  p.created_at,
  GREATEST(
    COALESCE(SUM(s.stock_qty - s.reserved_qty), 0),
    0
  )::integer AS available_stock
FROM public.products AS p
LEFT JOIN public.categories AS c
  ON c.id = p.category_id
LEFT JOIN public.inventory_sources AS s
  ON s.product_id = p.id
WHERE p.status IN ('published', 'out_of_stock')
GROUP BY
  p.id,
  p.sku,
  p.name,
  p.slug,
  p.description,
  p.category_id,
  c.name,
  c.slug,
  p.image_url,
  p.unit_label,
  p.selling_price,
  p.low_stock_threshold,
  p.created_at;

GRANT SELECT ON public.public_products_view TO anon, authenticated;

ANALYZE public.categories;
ANALYZE public.products;
