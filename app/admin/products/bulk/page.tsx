import { ArrowLeft, Package, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import BulkProductEditor, {
  type BulkEditorRow,
} from "@/components/admin/products/BulkProductEditor";
import PageHeader from "@/components/admin/PageHeader";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { adminButtonSecondary } from "@/lib/ui/admin";
import type {
  CatalogImportBatchRow,
  CategoryRow,
  ProductRow,
  ProductStatus,
} from "@/types/database";

export const metadata: Metadata = { title: "Bulk product editor · Zingo Admin" };

const PAGE_SIZE = 50;
const STATUSES = [
  "draft",
  "published",
  "out_of_stock",
  "unavailable",
  "discontinued",
] as const;

type StatusFilter = "all" | ProductStatus;
type SortKey = "newest" | "name_asc" | "price_asc" | "price_desc";

function parseStatus(value: string | undefined): StatusFilter {
  return value === "all"
    ? "all"
    : (STATUSES as readonly string[]).includes(value ?? "")
      ? (value as ProductStatus)
      : "draft";
}

function parseSort(value: string | undefined): SortKey {
  return value === "name_asc" ||
    value === "price_asc" ||
    value === "price_desc"
    ? value
    : "newest";
}

export default async function BulkProductsPage({
  searchParams,
}: {
  searchParams: Promise<{
    batch?: string;
    q?: string;
    status?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const status = parseStatus(params.status);
  const sort = parseSort(params.sort);
  const batch = params.batch && isUuid(params.batch) ? params.batch : null;
  const needle = (params.q ?? "").trim().slice(0, 100);
  const safeNeedle = needle.replace(/[%_,()"]/g, " ").trim();
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const page =
    Number.isFinite(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, 1000)
      : 1;

  const { supabase } = await requireAdmin();

  const countQueries = (["all", ...STATUSES] as const).map(
    async (bucket) => {
      let query = supabase
        .from("products")
        .select("id", { count: "exact", head: true });
      if (bucket !== "all") {
        query = query.eq("status", bucket);
      }
      if (batch) {
        query = query.eq("import_batch_id", batch);
      }
      if (safeNeedle) {
        query = query.or(
          `name.ilike.%${safeNeedle}%,sku.ilike.%${safeNeedle}%`,
        );
      }
      const { count } = await query;
      return [bucket, count ?? 0] as const;
    },
  );

  let productsQuery = supabase
    .from("products")
    .select("*", { count: "exact" });
  if (status !== "all") {
    productsQuery = productsQuery.eq("status", status);
  }
  if (batch) {
    productsQuery = productsQuery.eq("import_batch_id", batch);
  }
  if (safeNeedle) {
    productsQuery = productsQuery.or(
      `name.ilike.%${safeNeedle}%,sku.ilike.%${safeNeedle}%`,
    );
  }
  if (sort === "name_asc") {
    productsQuery = productsQuery.order("name", { ascending: true });
  } else if (sort === "price_asc") {
    productsQuery = productsQuery.order("selling_price", {
      ascending: true,
    });
  } else if (sort === "price_desc") {
    productsQuery = productsQuery.order("selling_price", {
      ascending: false,
    });
  } else {
    productsQuery = productsQuery.order("created_at", {
      ascending: false,
    });
  }

  const rangeStart = (page - 1) * PAGE_SIZE;
  const [
    productsResult,
    categoriesResult,
    counts,
    batchResult,
    schemaProbe,
  ] = await Promise.all([
    productsQuery.range(rangeStart, rangeStart + PAGE_SIZE - 1),
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    Promise.all(countQueries),
    batch
      ? supabase
          .from("catalog_import_batches")
          .select("*")
          .eq("id", batch)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("products")
      .select("brand, tags, image_sha256, import_batch_id")
      .limit(1),
  ]);

  const products = (productsResult.data ?? []) as ProductRow[];
  const productIds = products.map((product) => product.id);

  const { data: sources, error: sourcesError } =
    productIds.length > 0
      ? await supabase
          .from("inventory_sources")
          .select("product_id, stock_qty, reserved_qty")
          .in("product_id", productIds)
      : { data: [], error: null };

  const availableByProduct = new Map<string, number>();
  const sourceCountByProduct = new Map<string, number>();
  for (const source of sources ?? []) {
    availableByProduct.set(
      source.product_id,
      (availableByProduct.get(source.product_id) ?? 0) +
        source.stock_qty -
        source.reserved_qty,
    );
    sourceCountByProduct.set(
      source.product_id,
      (sourceCountByProduct.get(source.product_id) ?? 0) + 1,
    );
  }

  const rows: BulkEditorRow[] = products.map((product) => ({
    product,
    available: Math.max(0, availableByProduct.get(product.id) ?? 0),
    sourceCount: sourceCountByProduct.get(product.id) ?? 0,
  }));

  const total = productsResult.count ?? rows.length;
  const statusCounts = Object.fromEntries(counts) as Record<
    StatusFilter | ProductStatus,
    number
  >;

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title="Bulk product editor"
        description="Inline-edit drafts, apply bulk price/category/stock changes, and publish only after a validated review."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/products" className={adminButtonSecondary}>
              <Package size={15} aria-hidden="true" />
              Product management
            </Link>
            <Link
              href="/admin/import-studio"
              className={adminButtonSecondary}
            >
              <Sparkles size={15} aria-hidden="true" />
              Import studio
            </Link>
          </div>
        }
      />

      {batchResult.data && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-100">
          <div className="min-w-0">
            <p className="truncate font-bold">
              Reviewing:{" "}
              {(batchResult.data as CatalogImportBatchRow).archive_name}
            </p>
            <p className="text-xs">
              Showing drafts created by this import batch. Publishing is still
              manual and validated per product.
            </p>
          </div>
          <Link
            href={`/admin/import-studio/${batch}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold hover:underline"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Back to batch
          </Link>
        </div>
      )}

      {(productsResult.error || sourcesError) && (
        <p role="alert" className="alert alert-error mb-4">
          Some catalog rows could not be loaded
          {productsResult.error ? `: ${productsResult.error.message}` : "."}
        </p>
      )}

      <BulkProductEditor
        rows={rows}
        categories={(categoriesResult.data ?? []) as CategoryRow[]}
        page={page}
        total={total}
        pageSize={PAGE_SIZE}
        status={status}
        sort={sort}
        q={needle}
        batch={batch}
        statusCounts={statusCounts}
        loadError={categoriesResult.error?.message ?? null}
        setupError={schemaProbe.error?.message ?? null}
      />
    </div>
  );
}
