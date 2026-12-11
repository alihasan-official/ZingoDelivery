import { ArrowLeft, MapPin, Package, ShieldCheck, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import AddToCart from "@/components/storefront/AddToCart";
import ProductCard from "@/components/storefront/ProductCard";
import SiteFooter from "@/components/storefront/SiteFooter";
import { createClient } from "@/lib/supabase/server";
import { formatBdt, formatNumber } from "@/lib/utils/format";

type Params = Promise<{ slug: string }>;

async function loadProduct(slug: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("public_products_view")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  return data;
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await loadProduct(slug);

  if (!product) {
    return { title: "Product not found · ZingoDelivery" };
  }

  return {
    title: `${product.name} · ZingoDelivery`,
    description:
      product.description?.slice(0, 150) ??
      `Order ${product.name} (${product.unit_label}) in Chittagong with cash on delivery.`,
  };
}

export default async function ProductPage({ params }: { params: Params }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: product } = await supabase
    .from("public_products_view")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (!product) {
    notFound();
  }

  const { data: relatedRows } = product.category_id
    ? await supabase
        .from("public_products_view")
        .select("*")
        .eq("category_id", product.category_id)
        .neq("id", product.id)
        .order("created_at", { ascending: false })
        .limit(4)
    : { data: [] };

  const related = relatedRows ?? [];
  const available = Math.max(0, product.available_stock);
  const outOfStock = available <= 0;

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-16">
      <div className="container-page pt-6">
        <nav className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-subtle">
          <Link
            href="/"
            className="inline-flex items-center gap-1 font-semibold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Shop
          </Link>
          {product.category_name && product.category_slug && (
            <>
              <span aria-hidden="true">/</span>
              <Link
                href={`/?category=${encodeURIComponent(product.category_slug)}`}
                className="transition hover:text-brand-700 dark:hover:text-brand-300"
              >
                {product.category_name}
              </Link>
            </>
          )}
          <span aria-hidden="true">/</span>
          <span className="truncate text-muted">{product.name}</span>
        </nav>

        <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
          <div className="relative aspect-square overflow-hidden rounded-4xl border border-line bg-surface-2 shadow-soft">
            {product.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.image_url}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-subtle">
                <Package size={56} aria-hidden="true" />
              </span>
            )}
            {outOfStock && (
              <span className="badge absolute left-4 top-4 bg-ink/80 text-white backdrop-blur">
                Out of stock
              </span>
            )}
          </div>

          <div className="flex flex-col">
            {product.category_name && (
              <p className="eyebrow">{product.category_name}</p>
            )}
            <h1 className="display-2 mt-2 text-content">{product.name}</h1>

            <p className="mt-2 text-sm text-subtle">{product.unit_label}</p>

            <div className="mt-5 flex flex-wrap items-end gap-3">
              <p className="text-4xl font-black tracking-tighter text-content">
                {formatBdt(Number(product.selling_price))}
              </p>
              <span
                className={`badge ring-1 ring-inset ${
                  outOfStock
                    ? "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900"
                    : available <= product.low_stock_threshold
                      ? "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900"
                      : "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900"
                }`}
              >
                {outOfStock
                  ? "Out of stock"
                  : `${formatNumber(available)} in stock`}
              </span>
            </div>

            <div className="mt-6">
              <AddToCart
                product={{
                  id: product.id,
                  name: product.name,
                  slug: product.slug,
                  price: Number(product.selling_price),
                  imageUrl: product.image_url,
                  unitLabel: product.unit_label,
                  maxStock: available,
                }}
              />
            </div>

            {product.description && (
              <section className="card mt-6 p-5">
                <h2 className="eyebrow">About this product</h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted">
                  {product.description}
                </p>
              </section>
            )}

            <ul className="mt-5 space-y-3 rounded-3xl border border-line bg-surface-2/60 p-4 text-sm text-muted">
              <li className="flex items-start gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-brand-600 shadow-sm dark:text-brand-400">
                  <Wallet size={15} aria-hidden="true" />
                </span>
                Cash on delivery — pay the rider in BDT when it arrives.
              </li>
              <li className="flex items-start gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-brand-600 shadow-sm dark:text-brand-400">
                  <MapPin size={15} aria-hidden="true" />
                </span>
                Delivered across open Chittagong zones.
              </li>
              <li className="flex items-start gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-brand-600 shadow-sm dark:text-brand-400">
                  <ShieldCheck size={15} aria-hidden="true" />
                </span>
                Prices locked at checkout. No hidden fees.
              </li>
            </ul>
          </div>
        </div>

        {related.length > 0 && (
          <section className="mt-12">
            <p className="eyebrow">You may also like</p>
            <h2 className="title-1 mt-1.5 text-content">
              More in {product.category_name ?? "this aisle"}
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}
      </div>

      <SiteFooter />
    </main>
  );
}
