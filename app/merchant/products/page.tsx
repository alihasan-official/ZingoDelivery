import { Package, Pencil, Plus, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import ProductStatusPill from "@/components/admin/products/ProductStatusPill";
import { requireMerchant } from "@/lib/auth/require-merchant";
import { effectiveProductStatus } from "@/lib/products/status";
import {
  adminButton,
  adminButtonSecondary,
  adminCard,
} from "@/lib/ui/admin";
import { formatBdt, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Merchant products · ZingoDelivery" };

export default async function MerchantProductsPage() {
  const { supabase, user } = await requireMerchant();
  const { data: store, error: storeError } = await supabase
    .from("merchants")
    .select("id, is_active, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (storeError) {
    return (
      <div>
        <PageHeader eyebrow="Store operations" title="Products & stock" />
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Your catalog could not be loaded. Refresh to retry.
        </p>
      </div>
    );
  }

  if (!store) {
    return (
      <div>
        <PageHeader
          eyebrow="Store operations"
          title="Products & stock"
          description="Set up your store profile before adding products."
        />
        <div className={`${adminCard} p-6 text-center`}>
          <p className="text-sm text-muted">No store profile found yet.</p>
          <Link href="/merchant/store" className={`${adminButton} mt-3`}>
            Set up store profile
          </Link>
        </div>
      </div>
    );
  }

  const [productsResult, sourcesResult] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .eq("merchant_id", store.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("inventory_sources")
      .select("product_id, stock_qty, reserved_qty, source_type")
      .eq("source_type", "own"),
  ]);

  const products = productsResult.data ?? [];
  const productIds = new Set(products.map((product) => product.id));
  const stockByProduct = new Map<string, number>();
  for (const source of sourcesResult.data ?? []) {
    if (!productIds.has(source.product_id)) continue;
    stockByProduct.set(
      source.product_id,
      (stockByProduct.get(source.product_id) ?? 0) +
        source.stock_qty -
        source.reserved_qty,
    );
  }

  const loadError = productsResult.error ?? sourcesResult.error;
  const liveCount = products.filter((product) => {
    const available = Math.max(0, stockByProduct.get(product.id) ?? 0);
    return effectiveProductStatus(product.status, available) === "published";
  }).length;
  const lowStockCount = products.filter((product) => {
    const available = Math.max(0, stockByProduct.get(product.id) ?? 0);
    return (
      product.status === "published" &&
      available <= product.low_stock_threshold
    );
  }).length;

  return (
    <div>
      <PageHeader
        eyebrow="Store operations"
        title="Products & stock"
        description="Manage your menu or catalog, prices and live stock. Published items appear on the storefront once your store is approved."
        action={
          store.is_suspended ? undefined : (
            <Link href="/merchant/products/new" className={adminButton}>
              <Plus size={16} aria-hidden="true" />
              Add product
            </Link>
          )
        }
      />

      {store.is_suspended && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Your store is suspended. Catalog changes are disabled until an admin reactivates it.
        </p>
      )}

      {!store.is_active && !store.is_suspended && (
        <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Your store is awaiting admin approval. You can prepare your catalog now; customers will see it once approved.
        </p>
      )}

      {loadError && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Some product data could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="mb-4 grid grid-cols-3 gap-3">
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Total</p>
          <p className="text-xl font-black text-content">{formatNumber(products.length)}</p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Live</p>
          <p className="text-xl font-black text-emerald-700 dark:text-emerald-300">{formatNumber(liveCount)}</p>
        </div>
        <div className={`${adminCard} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Low stock</p>
          <p className="text-xl font-black text-amber-700 dark:text-amber-300">{formatNumber(lowStockCount)}</p>
        </div>
      </div>

      {products.length === 0 ? (
        <div className={`${adminCard} p-8 text-center`}>
          <Package size={28} className="mx-auto text-subtle" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-content">No products yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted">
            Add your first item with a price and stock quantity so customers can order it.
          </p>
          {!store.is_suspended && (
            <Link href="/merchant/products/new" className={`${adminButton} mt-4`}>
              <Plus size={16} aria-hidden="true" />
              Add product
            </Link>
          )}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {products.map((product) => {
            const available = Math.max(0, stockByProduct.get(product.id) ?? 0);
            const effective = effectiveProductStatus(product.status, available);
            const lowStock =
              effective === "published" && available <= product.low_stock_threshold;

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
                      <Package size={20} className="text-subtle" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-content">
                        {product.name}
                      </span>
                      <ProductStatusPill status={effective} />
                      {lowStock && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900">
                          <TriangleAlert size={11} aria-hidden="true" />
                          Low stock
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {product.sku ?? "No SKU"} · {product.unit_label}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      <span className="font-bold text-content">
                        {formatBdt(Number(product.selling_price))}
                      </span>
                      <span className={lowStock || effective === "out_of_stock" ? "font-semibold text-red-600 dark:text-red-300" : "text-muted"}>
                        {formatNumber(available)} in stock
                      </span>
                    </div>
                  </div>
                  <Link
                    href={`/merchant/products/${product.id}`}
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
