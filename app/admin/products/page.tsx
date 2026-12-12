import { Package, Pencil, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import ProductStatusPill from "@/components/admin/products/ProductStatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import {
  effectiveProductStatus,
  isStorefrontVisible,
} from "@/lib/products/status";
import { adminButton, adminButtonSecondary, adminCard } from "@/lib/ui/admin";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { ProductRow, ProductStatus } from "@/types/database";

export const metadata: Metadata = { title: "Products · Zingo Admin" };

type StatusFilter = "all" | ProductStatus;

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "published", label: "Live" },
  { value: "out_of_stock", label: "Out of stock" },
  { value: "draft", label: "Draft" },
  { value: "unavailable", label: "Unavailable" },
  { value: "discontinued", label: "Discontinued" },
];

function parseFilter(value: string | undefined): StatusFilter {
  return value === "published" ||
    value === "out_of_stock" ||
    value === "draft" ||
    value === "unavailable" ||
    value === "discontinued"
    ? value
    : "all";
}

type ProductRowView = {
  product: ProductRow;
  available: number;
  status: ProductStatus;
};

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const filter = parseFilter(status);
  const { supabase } = await requireAdmin();

  const [productsResult, categoriesResult, sourcesResult] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("categories").select("id, name"),
    supabase
      .from("inventory_sources")
      .select("product_id, stock_qty, reserved_qty"),
  ]);

  const products = productsResult.data ?? [];
  const categoryNames = new Map(
    (categoriesResult.data ?? []).map((category) => [
      category.id,
      category.name,
    ]),
  );

  const availableByProduct = new Map<string, number>();
  const sourceCountByProduct = new Map<string, number>();

  for (const source of sourcesResult.data ?? []) {
    const available = source.stock_qty - source.reserved_qty;
    availableByProduct.set(
      source.product_id,
      (availableByProduct.get(source.product_id) ?? 0) + available,
    );
    sourceCountByProduct.set(
      source.product_id,
      (sourceCountByProduct.get(source.product_id) ?? 0) + 1,
    );
  }

  const rows: ProductRowView[] = products.map((product) => {
    const available = Math.max(0, availableByProduct.get(product.id) ?? 0);

    return {
      product,
      available,
      status: effectiveProductStatus(product.status, available),
    };
  });

  const counts: Record<StatusFilter, number> = {
    all: rows.length,
    published: 0,
    out_of_stock: 0,
    draft: 0,
    unavailable: 0,
    discontinued: 0,
  };

  for (const row of rows) {
    counts[row.status] += 1;
  }

  const liveCount = counts.published;
  const outOfStockCount = counts.out_of_stock;
  const lowStockCount = rows.filter(
    (row) =>
      row.status === "published" &&
      row.available <= row.product.low_stock_threshold,
  ).length;
  const hiddenCount = rows.filter(
    (row) => !isStorefrontVisible(row.status),
  ).length;

  const visibleRows =
    filter === "all" ? rows : rows.filter((row) => row.status === filter);

  const loadFailed =
    Boolean(productsResult.error) ||
    Boolean(categoriesResult.error) ||
    Boolean(sourcesResult.error);

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title="Products"
        description="Storefront catalog, pricing, and hybrid stock sources."
        action={
          <Link href="/admin/products/new" className={adminButton}>
            <Plus size={16} aria-hidden="true" />
            Add product
          </Link>
        }
      />

      {loadFailed && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
        >
          Some catalog data could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Total
          </p>
          <p className="text-xl font-black text-content">
            {formatNumber(rows.length)}
          </p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Live
          </p>
          <p className="text-xl font-black text-emerald-700">
            {formatNumber(liveCount)}
          </p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Out of stock
          </p>
          <p className="text-xl font-black text-amber-700">
            {formatNumber(outOfStockCount)}
          </p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Low stock
          </p>
          <p className="text-xl font-black text-red-600">
            {formatNumber(lowStockCount)}
          </p>
          <p className="text-[11px] text-muted">
            {formatNumber(hiddenCount)} hidden
          </p>
        </div>
      </div>

      <div className="mb-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {FILTERS.map((tab) => {
          const active = filter === tab.value;
          const href =
            tab.value === "all"
              ? "/admin/products"
              : `/admin/products?status=${tab.value}`;

          return (
            <Link
              key={tab.value}
              href={href}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-content bg-content text-canvas"
                  : "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700 dark:border-brand-900"
              }`}
            >
              {tab.label} · {counts[tab.value]}
            </Link>
          );
        })}
      </div>

      {visibleRows.length === 0 ? (
        <div className={`${adminCard} px-6 py-12 text-center`}>
          <Package
            size={28}
            className="mx-auto text-subtle"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-content">
            {rows.length === 0 ? "No products yet" : "Nothing in this bucket"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {rows.length === 0
              ? "Add your first product, then attach own-warehouse or supplier stock."
              : "Switch tabs to see the rest of the catalog."}
          </p>
          {rows.length === 0 && (
            <Link href="/admin/products/new" className={`${adminButton} mt-4`}>
              <Plus size={16} aria-hidden="true" />
              Add product
            </Link>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {visibleRows.map(({ product, available, status: effective }) => {
            const sourceCount = sourceCountByProduct.get(product.id) ?? 0;
            const lowStock =
              effective === "published" &&
              available <= product.low_stock_threshold;
            const categoryName = product.category_id
              ? categoryNames.get(product.category_id)
              : null;

            return (
              <li key={product.id} className={`${adminCard} p-4`}>
                <div className="flex items-start gap-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2">
                    {product.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={product.image_url}
                        alt={product.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package
                        size={20}
                        className="text-subtle"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/products/${product.id}`}
                        className="truncate text-sm font-bold text-content hover:text-brand-700"
                      >
                        {product.name}
                      </Link>
                      <ProductStatusPill status={effective} />
                      {lowStock && (
                        <span className="inline-flex items-center rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-600 ring-1 ring-inset ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900">
                          Low stock
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 truncate text-xs text-muted">
                      {product.sku ?? "No SKU"} ·{" "}
                      {categoryName ?? "No category"} · {product.unit_label}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      <span className="font-bold text-content">
                        {formatBdt(Number(product.selling_price))}
                      </span>
                      <span
                        className={
                          lowStock || effective === "out_of_stock"
                            ? "font-semibold text-red-600"
                            : "text-muted"
                        }
                      >
                        {formatNumber(available)} available
                      </span>
                      <span className="text-muted">
                        {formatNumber(sourceCount)} source
                        {sourceCount === 1 ? "" : "s"}
                      </span>
                    </div>
                  </div>

                  <Link
                    href={`/admin/products/${product.id}`}
                    className={adminButtonSecondary}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Edit
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
