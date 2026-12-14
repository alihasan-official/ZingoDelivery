import type {
  WebsiteImportJobRow,
  WebsiteImportSourceRow,
} from "@/types/database";

/**
 * Client-safe source shape. The encrypted authorized-access credential is
 * deliberately removed before a row can reach a browser component.
 */
export type WebsiteImportSourceView = Omit<
  WebsiteImportSourceRow,
  "auth_secret_encrypted"
> & {
  has_stored_secret: boolean;
};

export type WebsiteImportJobView = Pick<
  WebsiteImportJobRow,
  | "id"
  | "source_id"
  | "job_type"
  | "parent_job_id"
  | "status"
  | "stage"
  | "platform"
  | "progress"
  | "pages_fetched"
  | "pages_failed"
  | "categories_found"
  | "products_found"
  | "images_found"
  | "total_products"
  | "processed_products"
  | "imported_products"
  | "updated_products"
  | "failed_products"
  | "skipped_products"
  | "error"
  | "summary"
  | "started_at"
  | "completed_at"
  | "created_at"
  | "updated_at"
>;

export function toWebsiteSourceView(
  row: WebsiteImportSourceRow,
): WebsiteImportSourceView {
  const { auth_secret_encrypted, ...safe } = row;
  return {
    ...safe,
    has_stored_secret: Boolean(auth_secret_encrypted),
  };
}

export function toWebsiteJobView(
  row: WebsiteImportJobRow,
): WebsiteImportJobView {
  return {
    id: row.id,
    source_id: row.source_id,
    job_type: row.job_type,
    parent_job_id: row.parent_job_id,
    status: row.status,
    stage: row.stage,
    platform: row.platform,
    progress: row.progress,
    pages_fetched: row.pages_fetched,
    pages_failed: row.pages_failed,
    categories_found: row.categories_found,
    products_found: row.products_found,
    images_found: row.images_found,
    total_products: row.total_products,
    processed_products: row.processed_products,
    imported_products: row.imported_products,
    updated_products: row.updated_products,
    failed_products: row.failed_products,
    skipped_products: row.skipped_products,
    error: row.error,
    summary: row.summary,
    started_at: row.started_at,
    completed_at: row.completed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function isActiveWebsiteJob(
  job: Pick<WebsiteImportJobView, "status">,
): boolean {
  return (
    job.status === "queued" ||
    job.status === "discovering" ||
    job.status === "extracting" ||
    job.status === "importing"
  );
}
