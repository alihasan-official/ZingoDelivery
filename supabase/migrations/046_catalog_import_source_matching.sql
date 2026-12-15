-- DeliveryHobe image/links matching for the Import Studio.
--
-- A ZIP batch can now carry a "links file" (DeliveryHobe product links).
-- Snapshots of those products are stored per batch so the worker can match
-- each uploaded photo to its source product (explicit CSV mapping, filename
-- product id, folder product id, exact image fingerprint, or product name)
-- and create drafts with the source name, price, description and tags already
-- filled in. Extra photos of the same product become gallery images instead
-- of duplicate products.

ALTER TABLE public.catalog_import_batches
  ADD COLUMN IF NOT EXISTS source_provider text,
  ADD COLUMN IF NOT EXISTS source_links_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS source_match_stage text;

ALTER TABLE public.catalog_import_batches
  DROP CONSTRAINT IF EXISTS catalog_import_batches_source_links_count_check;
ALTER TABLE public.catalog_import_batches
  ADD CONSTRAINT catalog_import_batches_source_links_count_check
  CHECK (source_links_count >= 0);

CREATE TABLE IF NOT EXISTS public.catalog_import_source_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL
    REFERENCES public.catalog_import_batches (id) ON DELETE CASCADE,
  external_id text NOT NULL,
  source_url text NOT NULL,
  name text NOT NULL,
  price numeric(12, 2) NOT NULL DEFAULT 0
    CONSTRAINT catalog_import_source_products_price_check CHECK (price >= 0),
  compare_at_price numeric(12, 2),
  currency text NOT NULL DEFAULT 'BDT',
  description text,
  tags text[] NOT NULL DEFAULT '{}',
  category_path text,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  image_hashes jsonb,
  available boolean NOT NULL DEFAULT true,
  explicit_entry_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT catalog_import_source_products_batch_external_key
    UNIQUE (batch_id, external_id)
);

CREATE INDEX IF NOT EXISTS idx_catalog_import_source_products_batch
  ON public.catalog_import_source_products (batch_id);

DROP TRIGGER IF EXISTS catalog_import_source_products_touch_updated_at
  ON public.catalog_import_source_products;
CREATE TRIGGER catalog_import_source_products_touch_updated_at
  BEFORE UPDATE ON public.catalog_import_source_products
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.catalog_import_source_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalog_import_source_products_admin_all
  ON public.catalog_import_source_products;
CREATE POLICY catalog_import_source_products_admin_all
  ON public.catalog_import_source_products
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

ALTER TABLE public.catalog_import_entries
  ADD COLUMN IF NOT EXISTS source_product_id uuid
    REFERENCES public.catalog_import_source_products (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS match_kind text,
  ADD COLUMN IF NOT EXISTS match_score numeric(5, 2);

ALTER TABLE public.catalog_import_entries
  DROP CONSTRAINT IF EXISTS catalog_import_entries_match_kind_check;
ALTER TABLE public.catalog_import_entries
  ADD CONSTRAINT catalog_import_entries_match_kind_check
  CHECK (
    match_kind IS NULL
    OR match_kind IN ('explicit', 'filename', 'folder', 'hash', 'name')
  );

CREATE INDEX IF NOT EXISTS idx_catalog_import_entries_source_product
  ON public.catalog_import_entries (source_product_id)
  WHERE source_product_id IS NOT NULL;

-- Create (or extend) a draft product from a matched source product:
--   * first photo of a source product creates the draft and fills the
--     source name, price, description and tags (category comes from the
--     ZIP folder mapping, which the admin already reviewed);
--   * further photos of the same source product are appended to the
--     product gallery and the entry is marked as a duplicate.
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

  PERFORM pg_advisory_xact_lock(hashtextextended(p_image_sha256, 0));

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

    IF NOT EXISTS (
      SELECT 1 FROM public.product_gallery_images
      WHERE product_id = v_sibling_product
        AND image_url = p_image_url
    ) THEN
      INSERT INTO public.product_gallery_images (
        product_id, image_url, alt, sort_order, is_primary
      )
      VALUES (v_sibling_product, p_image_url, NULL, v_gallery_order, false);
    END IF;

    UPDATE public.catalog_import_entries
    SET
      status = 'duplicate',
      source_product_id = p_source_product_id,
      source_sha256 = p_image_sha256,
      public_url = p_image_url,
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
    import_batch_id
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
    v_entry.batch_id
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
