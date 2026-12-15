-- ============================================================================
-- Migration: 050_backfill_api_source_keys.sql
--
-- Migration 047 introduced products.source_key and backfilled it from
-- website_import_product_links — but the website importer stores API ids as
-- "api:10359" while the backfill only accepted bare digits. Result: every
-- already-imported DeliveryHobe product stayed unkeyed (0 of 397), so the
-- dedupe lookup could never find them and new scans kept creating twins.
--
-- This backfill normalises the "api:" prefix, keys the oldest product per
-- supplier id, and leaves a twin unkeyed only when it cannot be keyed
-- without violating the unique index.
-- ============================================================================

UPDATE public.products AS p
SET source_key = k.source_key
FROM (
  SELECT DISTINCT ON (k.source_key) k.product_id, k.source_key
  FROM (
    SELECT
      l.product_id,
      'deliveryhobe:' || regexp_replace(l.external_key, '^api:', '', 'i') AS source_key,
      p2.created_at
    FROM public.website_import_product_links AS l
    JOIN public.products AS p2 ON p2.id = l.product_id
    WHERE l.product_id IS NOT NULL
      AND l.external_key ~* '^(api:)?[0-9]{1,12}$'
      AND l.source_url ILIKE '%deliveryhobe.com%'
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

COMMENT ON COLUMN public.products.source_key IS
  'Stable supplier identity, e.g. deliveryhobe:10359. Unique when set so the same supplier product is never imported twice. Website imports store "api:<id>" as external_key; the prefix is normalised away everywhere.';
