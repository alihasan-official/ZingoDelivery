-- Import reliability: per-product attempt counting and retry scheduling for
-- website_import_products. Failed imports retry with backoff (max 3 attempts
-- recorded at claim time) instead of being permanently lost on the first
-- transient error; completion reconciliation uses these columns together
-- with status to classify every discovered product.

ALTER TABLE public.website_import_products
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;

ALTER TABLE public.website_import_products
  ADD COLUMN IF NOT EXISTS next_retry_at timestamptz;

ALTER TABLE public.website_import_products
  DROP CONSTRAINT IF EXISTS website_import_products_attempts_check;

ALTER TABLE public.website_import_products
  ADD CONSTRAINT website_import_products_attempts_check
  CHECK (attempts >= 0);
