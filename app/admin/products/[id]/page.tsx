import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import PageHeader from "@/components/admin/PageHeader";
import ProductStatusPill from "@/components/admin/products/ProductStatusPill";
import InventoryManager from "@/components/admin/products/InventoryManager";
import ProductForm from "@/components/admin/products/ProductForm";
import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { effectiveProductStatus } from "@/lib/products/status";
import { adminButtonSecondary } from "@/lib/ui/admin";
import { formatBdt } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Edit product · Zingo Admin" };

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const { saved } = await searchParams;

  if (!isUuid(id)) {
    notFound();
  }

  const { supabase } = await requireAdmin();

  const [
    productResult,
    categoriesResult,
    sourcesResult,
    suppliersResult,
  ] = await Promise.all([
    supabase.from("products").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("inventory_sources")
      .select("*")
      .eq("product_id", id)
      .order("source_type", { ascending: true })
      .order("purchase_cost", { ascending: true }),
    supabase
      .from("suppliers")
      .select("id, name, is_active")
      .order("name", { ascending: true }),
  ]);

  if (productResult.error) {
    throw new Error("Product could not be loaded. Refresh to retry.");
  }

  const product = productResult.data;

  if (!product) {
    notFound();
  }

  const secondaryLoadError =
    categoriesResult.error ?? sourcesResult.error ?? suppliersResult.error;

  const sources = sourcesResult.data ?? [];
  const availableStock = Math.max(
    0,
    sources.reduce(
      (sum, source) => sum + source.stock_qty - source.reserved_qty,
      0,
    ),
  );
  const effectiveStatus = effectiveProductStatus(
    product.status,
    availableStock,
  );

  return (
    <div>
      <PageHeader
        eyebrow="Catalog"
        title={product.name}
        description={`${formatBdt(Number(product.selling_price))} · ${product.unit_label}`}
        action={
          <Link href="/admin/products" className={adminButtonSecondary}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to products
          </Link>
        }
      />

      {secondaryLoadError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          Some product data (categories, stock sources or suppliers) could
          not be loaded. Figures below may be incomplete — refresh before
          saving.
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ProductStatusPill status={effectiveStatus} />
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
          {availableStock} available
        </span>
        {saved === "1" && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900">
            Saved
          </span>
        )}
      </div>

      <ProductForm
        mode="edit"
        product={product}
        categories={categoriesResult.data ?? []}
        availableStock={availableStock}
      />

      <InventoryManager
        productId={product.id}
        sellingPrice={Number(product.selling_price)}
        lowStockThreshold={product.low_stock_threshold}
        sources={sources}
        suppliers={suppliersResult.data ?? []}
      />
    </div>
  );
}
