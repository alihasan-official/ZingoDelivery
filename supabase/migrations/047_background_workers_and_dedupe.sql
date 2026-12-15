-- ============================================================================
-- Migration: 047_background_workers_and_dedupe.sql
--
-- 1. Service-role workers.
--    The unattended cron route runs with the service role. Every import RPC
--    guarded by public.is_admin() would reject it (the service role has no
--    auth.uid()), so is_admin() now also accepts the service role. The
--    service key only ever exists on the server; browsers never see it.
--
-- 2. One catalogue row per supplier product.
--    public.products.source_key is a stable supplier identity
--    ("deliveryhobe:10359"). The website importer and the Import Studio both
--    consult it before creating a product, so the same DeliveryHobe product
--    can never be inserted twice — not by a second scan, a second source, a
--    second ZIP batch, or by switching between the two importers. A unique
--    partial index makes that a database guarantee, not a convention.
--    Existing links are backfilled so already-imported products are found.
--
-- 3. Background worker health.
--    website_import_settings remembers the last cron run, and
--    public.importer_background_status() exposes it (admin only) so the
--    admin screens can show whether unattended processing is actually alive.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Let the server-side service role act as the importer worker.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    coalesce(auth.role() = 'service_role', false)
    OR EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE id = auth.uid()
        AND role = 'admin'
        AND is_active
    );
$$;

-- ---------------------------------------------------------------------------
-- 2. Supplier identity on products.
-- ---------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS source_key text;

-- Backfill from existing DeliveryHobe links (one product per supplier id;
-- the oldest product wins if a duplicate pair already exists).
UPDATE public.products AS p
SET source_key = k.source_key
FROM (
  SELECT DISTINCT ON (l.external_key)
    l.product_id,
    'deliveryhobe:' || l.external_key AS source_key
  FROM public.website_import_product_links AS l
  WHERE l.external_key ~ '^[0-9]+$'
    AND l.source_url ILIKE '%deliveryhobe.com%'
  ORDER BY l.external_key, l.created_at ASC
) AS k
WHERE p.id = k.product_id
  AND p.source_key IS NULL;

-- Backfill from completed Import Studio batches too, one product per supplier
-- id (the oldest product wins).
UPDATE public.products AS p
SET source_key = k.source_key
FROM (
  SELECT DISTINCT ON (k.source_key) k.product_id, k.source_key
  FROM (
    SELECT
      e.product_id,
      'deliveryhobe:' || s.external_id AS source_key,
      p2.created_at
    FROM public.catalog_import_entries AS e
    JOIN public.catalog_import_source_products AS s
      ON s.id = e.source_product_id
    JOIN public.products AS p2
      ON p2.id = e.product_id
    WHERE e.product_id IS NOT NULL
      AND s.external_id ~ '^[0-9]+$'
      AND p2.source_key IS NULL
  ) AS k
  ORDER BY k.source_key, k.created_at ASC
) AS k
WHERE p.id = k.product_id
  AND p.source_key IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.products AS existing
    WHERE existing.source_key = k.source_key
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_source_key_unique
  ON public.products (source_key)
  WHERE source_key IS NOT NULL;

COMMENT ON COLUMN public.products.source_key IS
  'Stable supplier identity, e.g. deliveryhobe:10359. Unique when set so the same supplier product is never imported twice.';

-- ---------------------------------------------------------------------------
-- 3. Cron health bookkeeping.
-- ---------------------------------------------------------------------------
ALTER TABLE public.website_import_settings
  ADD COLUMN IF NOT EXISTS last_cron_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_cron_ok boolean,
  ADD COLUMN IF NOT EXISTS last_cron_detail text;

CREATE OR REPLACE FUNCTION public.importer_background_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings public.website_import_settings;
  v_cron_active boolean := false;
  v_http jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_settings
  FROM public.website_import_settings
  WHERE id = 1;

  BEGIN
    SELECT coalesce(j.active, false) INTO v_cron_active
    FROM cron.job AS j
    WHERE j.jobname = 'website-imports-auto-sync'
    LIMIT 1;
  EXCEPTION
    WHEN undefined_table OR insufficient_privilege THEN
      v_cron_active := false;
  END;

  BEGIN
    SELECT coalesce(jsonb_agg(r), '[]'::jsonb) INTO v_http
    FROM (
      SELECT
        h.status_code,
        h.error_msg,
        h.timed_out,
        h.created
      FROM net._http_response AS h
      ORDER BY h.created DESC
      LIMIT 5
    ) AS r;
  EXCEPTION
    WHEN undefined_table OR insufficient_privilege THEN
      v_http := '[]'::jsonb;
  END;

  RETURN jsonb_build_object(
    'cron_job_active', coalesce(v_cron_active, false),
    'last_cron_at', v_settings.last_cron_at,
    'last_cron_ok', v_settings.last_cron_ok,
    'last_cron_detail', v_settings.last_cron_detail,
    'recent_http', v_http,
    'now', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.importer_background_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importer_background_status() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Draft creation from a matched DeliveryHobe product, now idempotent.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_catalog_import_draft_from_source(
  p_entry_id uuid,
  p_source_product_id uuid,
  p_image_url text,
  p_image_sha256 text,
  p_price_override numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_entry public.catalog_import_entries;
  v_source public.catalog_import_source_products;
  v_existing_id uuid;
  v_sibling_product uuid;
  v_product_id uuid;
  v_source_key text;
  v_slug text;
  v_base text;
  v_sku text;
  v_prefix text;
  v_seq bigint;
  v_tags text[];
  v_price numeric(12, 2);
  v_attempt integer;
  v_gallery_order integer;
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

  SELECT * INTO v_source
  FROM public.catalog_import_source_products
  WHERE id = p_source_product_id
    AND batch_id = v_entry.batch_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Matched source product not found in this batch'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_entry.category_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.categories WHERE id = v_entry.category_id
  ) THEN
    RAISE EXCEPTION 'No category is mapped for this image'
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

  v_source_key := 'deliveryhobe:' || v_source.external_id;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_image_sha256, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(v_source_key, 0));

  -- A different photo of a product already created from this link: attach
  -- it to that product's gallery instead of creating a duplicate.
  SELECT e.product_id INTO v_sibling_product
  FROM public.catalog_import_entries AS e
  WHERE e.batch_id = v_entry.batch_id
    AND e.source_product_id = p_source_product_id
    AND e.product_id IS NOT NULL
  LIMIT 1;

  IF v_sibling_product IS NOT NULL THEN
    SELECT COALESCE(MAX(sort_order), 0) + 1
    INTO v_gallery_order
    FROM public.product_gallery_images
    WHERE product_id = v_sibling_product;

    INSERT INTO public.product_gallery_images (
      product_id, image_url, alt, sort_order, is_primary
    )
    VALUES (v_sibling_product, p_image_url, NULL, v_gallery_order, false)
    ON CONFLICT (product_id, image_url) DO NOTHING;

    UPDATE public.catalog_import_entries
    SET
      status = 'duplicate',
      source_product_id = p_source_product_id,
      source_sha256 = p_image_sha256,
      public_url = p_image_url,
      product_id = v_sibling_product,
      error = 'Extra photo added to the matching product gallery.',
      processed_at = now(),
      updated_at = now()
    WHERE id = p_entry_id;

    PERFORM public.refresh_catalog_import_batch(v_entry.batch_id);

    RETURN jsonb_build_object(
      'status', 'gallery',
      'product_id', v_sibling_product
    );
  END IF;

  -- The same supplier product already exists in the catalogue (from an
  -- earlier batch, the website importer, or a second source): never create
  -- a second product — add this photo to the existing one.
  SELECT id INTO v_existing_id
  FROM public.products
  WHERE source_key = v_source_key
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.products
    SET image_url = COALESCE(image_url, p_image_url)
    WHERE id = v_existing_id;

    SELECT COALESCE(MAX(sort_order), 0) + 1
    INTO v_gallery_order
    FROM public.product_gallery_images
    WHERE product_id = v_existing_id;

    INSERT INTO public.product_gallery_images (
      product_id, image_url, alt, sort_order, is_primary
    )
    VALUES (v_existing_id, p_image_url, NULL, v_gallery_order, false)
    ON CONFLICT (product_id, image_url) DO NOTHING;

    UPDATE public.catalog_import_entries
    SET
      status = 'duplicate',
      source_product_id = p_source_product_id,
      source_sha256 = p_image_sha256,
      public_url = p_image_url,
      product_id = v_existing_id,
      error = 'This DeliveryHobe product is already in the catalogue — the photo was added to it. No duplicate created.',
      processed_at = now(),
      updated_at = now()
    WHERE id = p_entry_id;

    PERFORM public.refresh_catalog_import_batch(v_entry.batch_id);

    RETURN jsonb_build_object(
      'status', 'already_in_catalogue',
      'product_id', v_existing_id
    );
  END IF;

  SELECT id INTO v_existing_id
  FROM public.products
  WHERE image_sha256 = p_image_sha256
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.catalog_import_entries
    SET
      status = 'duplicate',
      source_product_id = p_source_product_id,
      source_sha256 = p_image_sha256,
      public_url = p_image_url,
      product_id = v_existing_id,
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

  v_price := greatest(
    0,
    COALESCE(p_price_override, v_source.price, 0)
  );

  v_base := left(
    btrim(
      regexp_replace(lower(v_source.name), '[^a-z0-9]+', '-', 'g'),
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
    regexp_replace(
      COALESCE(
        (string_to_array(v_source.category_path, ' / '))[
          array_length(string_to_array(v_source.category_path, ' / '), 1)
        ],
        'GEN'
      ),
      '[^A-Za-z0-9]', '', 'g'
    )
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
    FROM unnest(COALESCE(v_source.tags, ARRAY[]::text[])) AS tag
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
    import_batch_id,
    source_key
  )
  VALUES (
    v_sku,
    left(v_source.name, 160),
    v_slug,
    NULLIF(left(coalesce(v_source.description, ''), 4000), ''),
    v_entry.category_id,
    p_image_url,
    '1 pc',
    v_price,
    'draft',
    5,
    NULL,
    v_tags,
    p_image_sha256,
    v_entry.batch_id,
    v_source_key
  )
  RETURNING id INTO v_product_id;

  -- Show stock for available products (100 pcs), zero for unavailable ones.
  INSERT INTO public.inventory_sources (
    product_id, source_type, purchase_cost, stock_qty, reserved_qty
  )
  VALUES (
    v_product_id, 'own', 0, CASE WHEN v_source.available THEN 100 ELSE 0 END, 0
  );

  UPDATE public.catalog_import_entries
  SET
    status = 'draft_ready',
    source_product_id = p_source_product_id,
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
