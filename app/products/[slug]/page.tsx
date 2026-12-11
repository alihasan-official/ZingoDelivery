import { ArrowLeft, MapPin, Package, ShieldCheck, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import AddToCart from "@/components/storefront/AddToCart";
import ProductCard from "@/components/storefront/ProductCard";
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
    <main className="min-h-[calc(100vh-3.5rem)] pb-16">
      <div className="mx-auto w-full max-w-6xl px-4 pt-5">
        <nav className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <Link
            href="/"
            className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-brand-700"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Shop
          </Link>
          {product.category_name && product.category_slug && (
            <>
              <span aria-hidden="true">/</span>
              <Link
                href={`/?category=${encodeURIComponent(product.category_slug)}`}
                className="hover:text-brand-700"
              >
                {product.category_name}
              </Link>
            </>
          )}
          <span aria-hidden="true">/</span>
          <span className="truncate text-slate-700">{product.name}</span>
        </nav>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="relative aspect-square overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            {product.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.image_url}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-slate-300">
                <Package size={56} aria-hidden="true" />
              </span>
            )}
            {outOfStock && (
              <span className="absolute left-3 top-3 rounded-full bg-slate-900/80 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
                Out of stock
              </span>
            )}
          </div>

          <div className="flex flex-col">
            {product.category_name && (
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">
                {product.category_name}
              </p>
            )}
            <h1 className="mt-1 text-2xl font-black leading-tight tracking-tight text-slate-900 sm:text-3xl">
              {product.name}
            </h1>

            <p className="mt-1 text-sm text-slate-500">{product.unit_label}</p>

            <div className="mt-4 flex flex-wrap items-end gap-3">
              <p className="text-3xl font-black tracking-tight text-slate-900">
                {formatBdt(Number(product.selling_price))}
              </p>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                  outOfStock
                    ? "bg-red-50 text-red-700 ring-red-200"
                    : available <= product.low_stock_threshold
                      ? "bg-amber-50 text-amber-700 ring-amber-200"
                      : "bg-emerald-50 text-emerald-700 ring-emerald-200"
                }`}
              >
                {outOfStock
                  ? "Out of stock"
                  : `${formatNumber(available)} in stock`}
              </span>
            </div>

            <div className="mt-5">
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
              <div className="mt-6">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  About this product
                </h2>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                  {product.description}
                </p>
              </div>
            )}

            <ul className="mt-6 space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              <li className="flex items-start gap-2">
                <Wallet
                  size={16}
                  className="mt-0.5 shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                Cash on delivery — pay the rider in BDT when it arrives.
              </li>
              <li className="flex items-start gap-2">
                <MapPin
                  size={16}
                  className="mt-0.5 shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                Delivered across open Chittagong zones.
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck
                  size={16}
                  className="mt-0.5 shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                Prices locked at checkout. No hidden fees.
              </li>
            </ul>
          </div>
        </div>

        {related.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-3 text-lg font-black tracking-tight text-slate-900">
              More in {product.category_name ?? "this aisle"}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
