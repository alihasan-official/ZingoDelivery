-- ============================================================================
-- ZingoDelivery v3.0 — Website catalogue importer (migration 042)
--
-- Additive admin-only feature:
--   * Persistent source websites + encrypted authorized-access credentials
--   * Resumable scan/import/sync jobs with lease-based background processing
--   * Discovered category tree, products, images, attributes and variations
--   * Review selections, source -> Zingo product links for safe synchronization
--   * Product gallery / variants / attributes destination tables
--
-- Safety:
--   * Every statement is additive; existing catalog rows are untouched.
--   * All importer tables are RLS-admin-only and denied to anon.
--   * Credentials are stored encrypted by the application (AES-256-GCM) and
--     are never selected into the browser payload.
--   * Job claim/release RPCs are SECURITY DEFINER and check admin or
--     service_role, so concurrent tabs/cron passes cannot double-process.
--
-- Run after 041. Idempotent.
-- ============================================================================

-- ============================================================================
-- 1. SOURCE WEBSITES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.website_import_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  label text,
  source_url text NOT NULL,
  source_host text NOT NULL,
  discovery_mode text NOT NULL DEFAULT 'auto'
    CONSTRAINT website_import_sources_discovery_mode_check CHECK (
      discovery_mode IN ('auto', 'shopify', 'woocommerce', 'generic')
    ),
  auth_type text NOT NULL DEFAULT 'none'
    CONSTRAINT website_import_sources_auth_type_check CHECK (
      auth_type IN ('none', 'basic', 'bearer', 'header')
    ),
  auth_username text,
  auth_header_name text,
  auth_secret_encrypted text,
  user_agent text,
  authorization_confirmed_at timestamptz,
  authorization_confirmed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  respect_robots boolean NOT NULL DEFAULT true,
  include_out_of_stock boolean NOT NULL DEFAULT true,
  download_images boolean NOT NULL DEFAULT true,
  max_images_per_product integer NOT NULL DEFAULT 6
    CONSTRAINT website_import_sources_max_images_check
    CHECK (max_images_per_product BETWEEN 1 AND 20),
  max_categories integer NOT NULL DEFAULT 100
    CONSTRAINT website_import_sources_max_categories_check
    CHECK (max_categories BETWEEN 1 AND 500),
  max_products integer NOT NULL DEFAULT 500
    CONSTRAINT website_import_sources_max_products_check
    CHECK (max_products BETWEEN 1 AND 5000),
  max_pages integer NOT NULL DEFAULT 1200
    CONSTRAINT website_import_sources_max_pages_check
    CHECK (max_pages BETWEEN 10 AND 10000),
  request_delay_ms integer NOT NULL DEFAULT 300
    CONSTRAINT website_import_sources_delay_check
    CHECK (request_delay_ms BETWEEN 0 AND 5000),
  default_product_status text NOT NULL DEFAULT 'draft'
    CONSTRAINT website_import_sources_default_status_check CHECK (
      default_product_status IN ('draft', 'published')
    ),
  currency text NOT NULL DEFAULT 'BDT'
    CONSTRAINT website_import_sources_currency_check CHECK (
      char_length(currency) BETWEEN 3 AND 8
    ),
  currency_rate numeric(12, 6) NOT NULL DEFAULT 1
    CONSTRAINT website_import_sources_currency_rate_check
    CHECK (currency_rate > 0 AND currency_rate <= 100000),
  price_markup_percent numeric(8, 2) NOT NULL DEFAULT 0
    CONSTRAINT website_import_sources_markup_check
    CHECK (price_markup_percent > -100 AND price_markup_percent <= 1000),
  default_category_id uuid REFERENCES public.categories (id) ON DELETE SET NULL,
  auto_sync_enabled boolean NOT NULL DEFAULT false,
  sync_interval_hours integer NOT NULL DEFAULT 24
    CONSTRAINT website_import_sources_sync_interval_check
    CHECK (sync_interval_hours BETWEEN 1 AND 720),
  sync_create_new boolean NOT NULL DEFAULT false,
  sync_update_price boolean NOT NULL DEFAULT true,
  sync_update_details boolean NOT NULL DEFAULT false,
  sync_update_images boolean NOT NULL DEFAULT false,
  next_sync_at timestamptz,
  last_scan_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS website_import_sources_url_uidx
  ON public.website_import_sources (source_url);
CREATE INDEX IF NOT EXISTS website_import_sources_host_idx
  ON public.website_import_sources (source_host);
CREATE INDEX IF NOT EXISTS website_import_sources_sync_idx
  ON public.website_import_sources (auto_sync_enabled, next_sync_at)
  WHERE auto_sync_enabled;

DROP TRIGGER IF EXISTS website_import_sources_touch_updated_at
  ON public.website_import_sources;
CREATE TRIGGER website_import_sources_touch_updated_at
  BEFORE UPDATE ON public.website_import_sources
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- 2. JOBS (scan / import / sync history)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.website_import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL
    REFERENCES public.website_import_sources (id) ON DELETE CASCADE,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  job_type text NOT NULL DEFAULT 'scan'
    CONSTRAINT website_import_jobs_type_check CHECK (
      job_type IN ('scan', 'import', 'sync')
    ),
  parent_job_id uuid
    REFERENCES public.website_import_jobs (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'queued'
    CONSTRAINT website_import_jobs_status_check CHECK (
      status IN (
        'queued', 'discovering', 'extracting', 'review',
        'importing', 'completed', 'failed', 'cancelled'
      )
    ),
  stage text,
  platform text,
  progress integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_progress_check
    CHECK (progress BETWEEN 0 AND 100),
  pages_fetched integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_pages_check CHECK (pages_fetched >= 0),
  pages_failed integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_pages_failed_check CHECK (pages_failed >= 0),
  categories_found integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_categories_check CHECK (categories_found >= 0),
  products_found integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_products_check CHECK (products_found >= 0),
  images_found integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_images_check CHECK (images_found >= 0),
  total_products integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_total_products_check CHECK (total_products >= 0),
  processed_products integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_processed_check CHECK (processed_products >= 0),
  imported_products integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_imported_check CHECK (imported_products >= 0),
  updated_products integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_updated_check CHECK (updated_products >= 0),
  failed_products integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_failed_products_check CHECK (failed_products >= 0),
  skipped_products integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_jobs_skipped_check CHECK (skipped_products >= 0),
  error text,
  summary text,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  lease_token uuid,
  lease_expires_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS website_import_jobs_source_created_idx
  ON public.website_import_jobs (source_id, created_at DESC);
CREATE INDEX IF NOT EXISTS website_import_jobs_status_idx
  ON public.website_import_jobs (status, created_at DESC);
CREATE INDEX IF NOT EXISTS website_import_jobs_parent_idx
  ON public.website_import_jobs (parent_job_id)
  WHERE parent_job_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS website_import_jobs_lease_idx
  ON public.website_import_jobs (lease_expires_at)
  WHERE lease_expires_at IS NOT NULL;

DROP TRIGGER IF EXISTS website_import_jobs_touch_updated_at
  ON public.website_import_jobs;
CREATE TRIGGER website_import_jobs_touch_updated_at
  BEFORE UPDATE ON public.website_import_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- 3. DISCOVERED CATEGORY TREE (per job snapshot)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.website_import_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL
    REFERENCES public.website_import_jobs (id) ON DELETE CASCADE,
  parent_id uuid
    REFERENCES public.website_import_categories (id) ON DELETE CASCADE,
  external_id text,
  source_path text NOT NULL,
  name text NOT NULL,
  source_url text,
  image_url text,
  description text,
  depth integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_categories_depth_check CHECK (depth >= 0),
  product_count integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_categories_count_check CHECK (product_count >= 0),
  selected boolean NOT NULL DEFAULT true,
  zingo_category_id uuid
    REFERENCES public.categories (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT website_import_categories_job_path_key
    UNIQUE (job_id, source_path)
);

CREATE INDEX IF NOT EXISTS website_import_categories_job_parent_idx
  ON public.website_import_categories (job_id, parent_id);
CREATE INDEX IF NOT EXISTS website_import_categories_external_idx
  ON public.website_import_categories (job_id, external_id)
  WHERE external_id IS NOT NULL;

DROP TRIGGER IF EXISTS website_import_categories_touch_updated_at
  ON public.website_import_categories;
CREATE TRIGGER website_import_categories_touch_updated_at
  BEFORE UPDATE ON public.website_import_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- 4. PAGES QUEUE (resumable crawl frontier)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.website_import_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL
    REFERENCES public.website_import_jobs (id) ON DELETE CASCADE,
  category_id uuid
    REFERENCES public.website_import_categories (id) ON DELETE SET NULL,
  url text NOT NULL,
  kind text NOT NULL DEFAULT 'product'
    CONSTRAINT website_import_pages_kind_check CHECK (
      kind IN (
        'home', 'category', 'product', 'sitemap',
        'shopify_products', 'shopify_collections',
        'woo_products', 'woo_categories'
      )
    ),
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT website_import_pages_status_check CHECK (
      status IN ('pending', 'processing', 'done', 'failed', 'skipped')
    ),
  depth integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_pages_depth_check CHECK (depth >= 0),
  attempts integer NOT NULL DEFAULT 0
    CONSTRAINT website_import_pages_attempts_check CHECK (attempts >= 0),
  http_status integer,
  error text,
  fetched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT website_import_pages_job_url_key UNIQUE (job_id, url)
);

CREATE INDEX IF NOT EXISTS website_import_pages_pending_idx
  ON public.website_import_pages (job_id, status, id);
CREATE INDEX IF NOT EXISTS website_import_pages_kind_idx
  ON public.website_import_pages (job_id, kind, status);

DROP TRIGGER IF EXISTS website_import_pages_touch_updated_at
  ON public.website_import_pages;
CREATE TRIGGER website_import_pages_touch_updated_at
  BEFORE UPDATE ON public.website_import_pages
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- 5. DISCOVERED PRODUCTS (per job snapshot)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.website_import_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL
    REFERENCES public.website_import_jobs (id) ON DELETE CASCADE,
  category_id uuid
    REFERENCES public.website_import_categories (id) ON DELETE SET NULL,
  source_url text NOT NULL,
  external_id text,
  name text NOT NULL,
  description text,
  brand text,
  sku text,
  price numeric(12, 2) NOT NULL DEFAULT 0
    CONSTRAINT website_import_products_price_check CHECK (price >= 0),
  compare_at_price numeric(12, 2)
    CONSTRAINT website_import_products_compare_check
    CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
  currency text NOT NULL DEFAULT 'BDT'
    CONSTRAINT website_import_products_currency_check
    CHECK (char_length(currency) BETWEEN 3 AND 8),
  availability text,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  source_collections text[] NOT NULL DEFAULT '{}'::text[],
  images jsonb NOT NULL DEFAULT '[]'::jsonb
    CONSTRAINT website_import_products_images_array_check
    CHECK (jsonb_typeof(images) = 'array'),
  attributes jsonb NOT NULL DEFAULT '[]'::jsonb
    CONSTRAINT website_import_products_attributes_array_check
    CHECK (jsonb_typeof(attributes) = 'array'),
  variations jsonb NOT NULL DEFAULT '[]'::jsonb
    CONSTRAINT website_import_products_variations_array_check
    CHECK (jsonb_typeof(variations) = 'array'),
  selected boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'ready'
    CONSTRAINT website_import_products_status_check CHECK (
      status IN (
        'ready', 'importing', 'imported', 'failed', 'skipped', 'missing'
      )
    ),
  imported_product_id uuid
    REFERENCES public.products (id) ON DELETE SET NULL,
  importing_job_id uuid
    REFERENCES public.website_import_jobs (id) ON DELETE SET NULL,
  source_hash text,
  error text,
  discovered_at timestamptz NOT NULL DEFAULT now(),
  imported_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT website_import_products_job_url_key UNIQUE (job_id, source_url)
);

CREATE INDEX IF NOT EXISTS website_import_products_job_status_idx
  ON public.website_import_products (job_id, status, selected);
CREATE INDEX IF NOT EXISTS website_import_products_category_idx
  ON public.website_import_products (job_id, category_id);
CREATE INDEX IF NOT EXISTS website_import_products_imported_idx
  ON public.website_import_products (imported_product_id)
  WHERE imported_product_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS website_import_products_name_idx
  ON public.website_import_products (job_id, lower(name));

DROP TRIGGER IF EXISTS website_import_products_touch_updated_at
  ON public.website_import_products;
CREATE TRIGGER website_import_products_touch_updated_at
  BEFORE UPDATE ON public.website_import_products
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- 6. SOURCE -> ZINGO PRODUCT LINKS (sync identity)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.website_import_product_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL
    REFERENCES public.website_import_sources (id) ON DELETE CASCADE,
  external_key text NOT NULL,
  source_url text NOT NULL,
  product_id uuid NOT NULL
    REFERENCES public.products (id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  last_synced_at timestamptz,
  last_hash text,
  last_price numeric(12, 2),
  sync_status text NOT NULL DEFAULT 'active'
    CONSTRAINT website_import_product_links_status_check CHECK (
      sync_status IN ('active', 'missing', 'error')
    ),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT website_import_product_links_source_key_key
    UNIQUE (source_id, external_key)
);

CREATE INDEX IF NOT EXISTS website_import_product_links_product_idx
  ON public.website_import_product_links (product_id);
CREATE INDEX IF NOT EXISTS website_import_product_links_source_status_idx
  ON public.website_import_product_links (source_id, sync_status);

DROP TRIGGER IF EXISTS website_import_product_links_touch_updated_at
  ON public.website_import_product_links;
CREATE TRIGGER website_import_product_links_touch_updated_at
  BEFORE UPDATE ON public.website_import_product_links
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================================
-- 7. JOB LOG
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.website_import_events (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  job_id uuid NOT NULL
    REFERENCES public.website_import_jobs (id) ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'info'
    CONSTRAINT website_import_events_level_check CHECK (
      level IN ('info', 'success', 'warn', 'error')
    ),
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS website_import_events_job_idx
  ON public.website_import_events (job_id, id DESC);

-- ============================================================================
-- 8. IMPORTED PRODUCT MEDIA / VARIANTS / ATTRIBUTES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_gallery_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL
    REFERENCES public.products (id) ON DELETE CASCADE,
  image_url text NOT NULL,
  source_url text,
  alt text,
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_gallery_images_product_url_key
    UNIQUE (product_id, image_url)
);

CREATE INDEX IF NOT EXISTS product_gallery_images_product_idx
  ON public.product_gallery_images (product_id, sort_order);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL
    REFERENCES public.products (id) ON DELETE CASCADE,
  source_variant_id text,
  name text NOT NULL,
  sku text,
  price numeric(12, 2)
    CONSTRAINT product_variants_price_check CHECK (price IS NULL OR price >= 0),
  compare_at_price numeric(12, 2)
    CONSTRAINT product_variants_compare_check
    CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT product_variants_attributes_object_check
    CHECK (jsonb_typeof(attributes) = 'object'),
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_variants_product_idx
  ON public.product_variants (product_id, sort_order);

DROP TRIGGER IF EXISTS product_variants_touch_updated_at
  ON public.product_variants;
CREATE TRIGGER product_variants_touch_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.product_attributes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL
    REFERENCES public.products (id) ON DELETE CASCADE,
  name text NOT NULL,
  value text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_attributes_product_key
    UNIQUE (product_id, name, value)
);

CREATE INDEX IF NOT EXISTS product_attributes_product_idx
  ON public.product_attributes (product_id, sort_order);

-- ============================================================================
-- 9. RLS (admin-only importer surfaces)
-- ============================================================================

ALTER TABLE public.website_import_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_import_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_import_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_import_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_import_product_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_import_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_gallery_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_attributes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS website_import_sources_admin_all
  ON public.website_import_sources;
CREATE POLICY website_import_sources_admin_all
  ON public.website_import_sources
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS website_import_jobs_admin_all
  ON public.website_import_jobs;
CREATE POLICY website_import_jobs_admin_all
  ON public.website_import_jobs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS website_import_categories_admin_all
  ON public.website_import_categories;
CREATE POLICY website_import_categories_admin_all
  ON public.website_import_categories
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS website_import_pages_admin_all
  ON public.website_import_pages;
CREATE POLICY website_import_pages_admin_all
  ON public.website_import_pages
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS website_import_products_admin_all
  ON public.website_import_products;
CREATE POLICY website_import_products_admin_all
  ON public.website_import_products
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS website_import_product_links_admin_all
  ON public.website_import_product_links;
CREATE POLICY website_import_product_links_admin_all
  ON public.website_import_product_links
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS website_import_events_admin_all
  ON public.website_import_events;
CREATE POLICY website_import_events_admin_all
  ON public.website_import_events
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS product_gallery_images_admin_all
  ON public.product_gallery_images;
CREATE POLICY product_gallery_images_admin_all
  ON public.product_gallery_images
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS product_variants_admin_all
  ON public.product_variants;
CREATE POLICY product_variants_admin_all
  ON public.product_variants
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS product_attributes_admin_all
  ON public.product_attributes;
CREATE POLICY product_attributes_admin_all
  ON public.product_attributes
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.website_import_sources,
  public.website_import_jobs,
  public.website_import_categories,
  public.website_import_pages,
  public.website_import_products,
  public.website_import_product_links,
  public.website_import_events,
  public.product_gallery_images,
  public.product_variants,
  public.product_attributes
TO authenticated;

-- ============================================================================
-- 10. JOB COUNT REFRESH RPC
-- ============================================================================

CREATE OR REPLACE FUNCTION public.refresh_website_import_job_counts(
  p_job_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_categories integer := 0;
  v_products integer := 0;
  v_images integer := 0;
BEGIN
  IF NOT (public.is_admin() OR COALESCE(auth.role(), '') = 'service_role') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.website_import_categories AS c
  SET product_count = counts.product_count
  FROM (
    SELECT
      p.category_id,
      COUNT(*)::integer AS product_count
    FROM public.website_import_products AS p
    WHERE p.job_id = p_job_id
      AND p.category_id IS NOT NULL
    GROUP BY p.category_id
  ) AS counts
  WHERE c.id = counts.category_id
    AND c.job_id = p_job_id;

  UPDATE public.website_import_categories
  SET product_count = 0
  WHERE job_id = p_job_id
    AND id NOT IN (
      SELECT DISTINCT category_id
      FROM public.website_import_products
      WHERE job_id = p_job_id
        AND category_id IS NOT NULL
    );

  SELECT COUNT(*)::integer
  INTO v_categories
  FROM public.website_import_categories
  WHERE job_id = p_job_id;

  SELECT
    COUNT(*)::integer,
    COALESCE(SUM(jsonb_array_length(images)), 0)::integer
  INTO v_products, v_images
  FROM public.website_import_products
  WHERE job_id = p_job_id;

  UPDATE public.website_import_jobs
  SET
    categories_found = COALESCE(v_categories, 0),
    products_found = COALESCE(v_products, 0),
    images_found = COALESCE(v_images, 0),
    updated_at = now()
  WHERE id = p_job_id;

  RETURN jsonb_build_object(
    'categories_found', COALESCE(v_categories, 0),
    'products_found', COALESCE(v_products, 0),
    'images_found', COALESCE(v_images, 0)
  );
END;
$$;

-- ============================================================================
-- 11. LEASE CLAIM / RELEASE RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_website_import_job(
  p_job_id uuid,
  p_lease_seconds integer DEFAULT 90
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.website_import_jobs;
  v_token uuid := gen_random_uuid();
  v_seconds integer := greatest(15, least(COALESCE(p_lease_seconds, 90), 600));
BEGIN
  IF NOT (public.is_admin() OR COALESCE(auth.role(), '') = 'service_role') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.website_import_jobs
  SET
    lease_token = v_token,
    lease_expires_at = now() + make_interval(secs => v_seconds),
    started_at = COALESCE(started_at, now()),
    status = CASE
      WHEN status = 'queued' AND job_type = 'import' THEN 'importing'
      WHEN status = 'queued' THEN 'discovering'
      ELSE status
    END,
    stage = COALESCE(
      stage,
      CASE
        WHEN job_type = 'import' THEN 'Importing approved products'
        WHEN job_type = 'sync' THEN 'Checking the live catalogue'
        ELSE 'Discovering catalogue pages'
      END
    ),
    updated_at = now()
  WHERE id = p_job_id
    AND status IN ('queued', 'discovering', 'extracting', 'importing')
    AND (lease_expires_at IS NULL OR lease_expires_at < now())
  RETURNING * INTO v_job;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('claimed', false);
  END IF;

  RETURN jsonb_build_object(
    'claimed', true,
    'lease_token', v_token,
    'job', to_jsonb(v_job)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_website_import_job(
  p_job_id uuid,
  p_lease_token uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT (public.is_admin() OR COALESCE(auth.role(), '') = 'service_role') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.website_import_jobs
  SET
    lease_token = NULL,
    lease_expires_at = NULL,
    updated_at = now()
  WHERE id = p_job_id
    AND lease_token = p_lease_token;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_website_import_job_counts(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_website_import_job_counts(uuid)
  TO authenticated;

REVOKE ALL ON FUNCTION public.claim_website_import_job(uuid, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_website_import_job(uuid, integer)
  TO authenticated;

REVOKE ALL ON FUNCTION public.release_website_import_job(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_website_import_job(uuid, uuid)
  TO authenticated;

ANALYZE public.website_import_sources;
ANALYZE public.website_import_jobs;
ANALYZE public.website_import_categories;
ANALYZE public.website_import_pages;
ANALYZE public.website_import_products;
