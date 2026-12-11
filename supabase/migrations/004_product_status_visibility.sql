-- ============================================================================
-- 004 — Product status visibility
--
-- Storefront rules:
--   * published    → visible; status is recomputed from live stock
--   * out_of_stock → visible as sold out (no stock, or manually sold out)
--   * draft / unavailable / discontinued → hidden
--
-- The view still exposes no supplier, source, or purchase-cost columns.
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
