-- Custom JS storefront API discovery (e.g. DeliveryHobe-style shops whose
-- products only exist behind a JSON API on an api.* subdomain). Scan jobs
-- queue paginated API feed pages as kind 'api_products'.

ALTER TABLE public.website_import_pages
  DROP CONSTRAINT IF EXISTS website_import_pages_kind_check;

ALTER TABLE public.website_import_pages
  ADD CONSTRAINT website_import_pages_kind_check CHECK (
    kind IN (
      'home', 'category', 'product', 'sitemap',
      'shopify_products', 'shopify_collections',
      'woo_products', 'woo_categories', 'api_products'
    )
  );
