import { ArrowLeft, Archive } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import PageHeader from "@/components/admin/PageHeader";
import ProductStatusPill from "@/components/admin/products/ProductStatusPill";
import MerchantProductActions from "@/components/merchant/MerchantProductActions";
import MerchantProductForm from "@/components/merchant/MerchantProductForm";
import { requireMerchant } from "@/lib/auth/require-merchant";
import { isUuid } from "@/lib/forms/parse";
import { effectiveProductStatus } from "@/lib/products/status";
import { adminButtonSecondary, adminCard } from "@/lib/ui/admin";
import { formatBdt } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Edit merchant product · ZingoDelivery" };

export default async function EditMerchantProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const { saved } = await searchParams;
  if (!isUuid(id)) notFound();

  const { supabase, user } = await requireMerchant();
  const { data: store } = await supabase
    .from("merchants")
    .select("id, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!store) notFound();

  const [productResult, categoriesResult, sourceResult] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .eq("id", id)
      .eq("merchant_id", store.id)
      .maybeSingle(),
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("inventory_sources")
      .select("id, stock_qty, reserved_qty, purchase_cost, source_type")
      .eq("product_id", id)
      .eq("source_type", "own")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);

  if (productResult.error) {
    throw new Error("Product could not be loaded. Refresh to retry.");
  }

  const product = productResult.data;
  if (!product) notFound();

  const source = sourceResult.data;
  const available = Math.max(
    0,
    (source?.stock_qty ?? 0) - (source?.reserved_qty ?? 0),
  );
  const effective = effectiveProductStatus(product.status, available);

  return (
    <div>
      <PageHeader
        eyebrow="Store operations"
        title={product.name}
        description={`${formatBdt(Number(product.selling_price))} · ${product.unit_label}`}
        action={
          <Link href="/merchant/products" className={adminButtonSecondary}>
            <ArrowLeft size={15} aria-hidden="true" />
            All products
          </Link>
        }
      />

      {store.is_suspended && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Your store is suspended. Catalog changes are disabled.
        </p>
      )}

      {saved === "1" && (
        <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          Product saved.
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ProductStatusPill status={effective} />
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
          {available} available
        </span>
        {source && source.reserved_qty > 0 && (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-900">
            {source.reserved_qty} reserved
          </span>
        )}
      </div>

      {categoriesResult.error && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Categories could not be loaded; saving keeps the current category.
        </p>
      )}

      <MerchantProductForm
        mode="edit"
        product={product}
        categories={categoriesResult.data ?? []}
        stockQty={source?.stock_qty ?? 0}
        purchaseCost={Number(source?.purchase_cost ?? 0)}
      />

      {!store.is_suspended && product.status !== "discontinued" && (
        <section className={`${adminCard} mt-5 p-4 sm:p-5`}>
          <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
            <Archive size={16} aria-hidden="true" />
            Archive product
          </h2>
          <p className="mt-1 text-xs text-muted">
            Hides the product from your storefront. Past orders and receipts keep
            their item history.
          </p>
          <div className="mt-3">
            <MerchantProductActions productId={product.id} />
          </div>
        </section>
      )}
    </div>
  );
}
