import {
  ChevronRight,
  MapPin,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import AddToCart from "@/components/storefront/AddToCart";
import ProductImage from "@/components/storefront/ProductImage";
import FavoriteButton from "@/components/storefront/FavoriteButton";
import ProductBuyBar from "@/components/storefront/ProductBuyBar";
import ProductCard from "@/components/storefront/ProductCard";
import SiteFooter from "@/components/storefront/SiteFooter";
import { categoryPath } from "@/lib/catalog/categories";
import { createClient } from "@/lib/supabase/server";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { CategoryRow } from "@/types/database";

type Params = Promise<{ slug: string }>;

// cache() dedupes the metadata + page lookups into one query per request.
const loadProduct = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_products_view")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  return { product: data, error };
});

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const { product, error } = await loadProduct(slug);

  if (error) {
    return { title: "Product · ZingoDelivery" };
  }

  if (!product) {
    return { title: "Product not found · ZingoDelivery" };
  }

  const description =
    product.description?.slice(0, 150) ??
    `Order ${product.name} (${product.unit_label}) in Chittagong with cash on delivery.`;
  const imageUrl = product.image_url ?? "/images/zingo-icon.png";

  return {
    title: `${product.name} · ZingoDelivery`,
    description,
    openGraph: {
      title: `${product.name} · ZingoDelivery`,
      description,
      siteName: "ZingoDelivery",
      type: "website",
      images: [
        {
          url: imageUrl,
          alt: product.name,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${product.name} · ZingoDelivery`,
      description,
      images: [imageUrl],
    },
  };
}

const TRUST_POINTS = [
  {
    icon: Wallet,
    title: "Cash on delivery",
    body: "Pay the rider in BDT when it arrives.",
  },
  {
    icon: MapPin,
    title: "Chittagong delivery",
    body: "Delivered across open zones by local riders.",
  },
  {
    icon: ShieldCheck,
    title: "No hidden fees",
    body: "You see the exact total before placing your order.",
  },
];

export default async function ProductPage({ params }: { params: Params }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { product, error: productError } = await loadProduct(slug);

  if (productError && !product) {
    return (
      <main className="mx-auto w-full max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-black tracking-tight text-content">
          Product could not be loaded
        </h1>
        <p role="alert" className="mt-2 text-sm text-muted">
          This product may still exist — the catalog hit a problem. Refresh
          to try again.
        </p>
        <Link href="/" className="btn btn-md btn-primary mt-6 inline-flex">
          Back to shop
        </Link>
      </main>
    );
  }

  if (!product) {
    notFound();
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [categoriesResult, relatedResult] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    product.category_id
      ? supabase
          .from("public_products_view")
          .select("*")
          .eq("category_id", product.category_id)
          .neq("id", product.id)
          .gt("available_stock", 0)
          .order("created_at", { ascending: false })
          .limit(4)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const categories = (categoriesResult.data ?? []) as CategoryRow[];
  const categoryTrail = product.category_id
    ? categoryPath(categories, product.category_id)
    : [];
  const relatedRows = relatedResult.data;
  const relatedError = relatedResult.error;

  const related = relatedRows ?? [];

  // Only read favorite flags for this product and its related rail instead of
  // loading every favorite the customer has ever saved.
  let favoriteIds = new Set<string>();
  if (user) {
    const favoriteProductIds = [product.id, ...related.map((item) => item.id)];
    const { data: favoriteRows } = await supabase
      .from("product_favorites")
      .select("product_id")
      .eq("user_id", user.id)
      .in("product_id", favoriteProductIds);
    favoriteIds = new Set((favoriteRows ?? []).map((row) => row.product_id));
  }
  const isFavorite = favoriteIds.has(product.id);

  const available = Math.max(0, product.available_stock);
  const outOfStock = available <= 0;
  const lowStock = !outOfStock && available <= product.low_stock_threshold;
  const cartProduct = {
    id: product.id,
    name: product.name,
    slug: product.slug,
    price: Number(product.selling_price),
    imageUrl: product.image_url,
    unitLabel: product.unit_label,
    maxStock: available,
  };

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-28 lg:pb-16">
      <div className="container-page pt-5 sm:pt-6">
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-subtle"
        >
          <Link
            href="/"
            className="inline-flex min-h-11 items-center font-semibold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
          >
            Shop
          </Link>
          {categoryTrail.length > 0
            ? categoryTrail.map((category) => (
                <span
                  key={category.id}
                  className="inline-flex min-w-0 items-center gap-1.5"
                >
                  <ChevronRight
                    size={13}
                    className="shrink-0 text-line"
                    aria-hidden="true"
                  />
                  <Link
                    href={`/?category=${encodeURIComponent(category.slug)}`}
                    className="inline-flex min-h-11 items-center truncate transition hover:text-brand-700 dark:hover:text-brand-300"
                  >
                    {category.name}
                  </Link>
                </span>
              ))
            : product.category_name &&
              product.category_slug && (
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <ChevronRight
                    size={13}
                    className="shrink-0 text-line"
                    aria-hidden="true"
                  />
                  <Link
                    href={`/?category=${encodeURIComponent(product.category_slug)}`}
                    className="inline-flex min-h-11 items-center truncate transition hover:text-brand-700 dark:hover:text-brand-300"
                  >
                    {product.category_name}
                  </Link>
                </span>
              )}
          <ChevronRight
            size={13}
            className="shrink-0 text-line"
            aria-hidden="true"
          />
          <span className="truncate text-muted">{product.name}</span>
        </nav>

        <div className="mt-5 grid gap-6 lg:grid-cols-2 lg:gap-10">
          <div className="relative aspect-square self-start overflow-hidden rounded-4xl border border-line bg-surface-2 shadow-soft lg:sticky lg:top-24">
            <ProductImage
              src={product.image_url}
              alt={product.name}
              iconSize={56}
              eager
              className={`h-full w-full object-cover ${
                outOfStock ? "opacity-70 grayscale" : ""
              }`}
            />

            {outOfStock && (
              <span className="badge absolute left-4 top-4 bg-ink/80 text-white backdrop-blur">
                Out of stock
              </span>
            )}
            {lowStock && (
              <span className="badge absolute left-4 top-4 bg-amber-400/95 text-amber-950 shadow-sm">
                Only {available} left
              </span>
            )}
          </div>

          <div className="flex min-w-0 flex-col">
            {product.category_name && (
              <p className="eyebrow">{product.category_name}</p>
            )}
            <h1 className="display-2 mt-2 text-content">{product.name}</h1>
            <p className="mt-2 text-sm text-subtle">{product.unit_label}</p>

            <div className="mt-5 flex flex-wrap items-end gap-x-3 gap-y-2">
              <p className="text-4xl font-black tabular-nums tracking-tighter text-content">
                {formatBdt(Number(product.selling_price))}
              </p>
              <span
                className={`badge ring-1 ring-inset ${
                  outOfStock
                    ? "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900"
                    : lowStock
                      ? "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900"
                      : "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900"
                }`}
              >
                {outOfStock
                  ? "Out of stock"
                  : `${formatNumber(available)} in stock`}
              </span>
            </div>

            <div className="mt-6 flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <AddToCart product={cartProduct} />
              </div>
              <FavoriteButton
                productId={product.id}
                productName={product.name}
                initialFavorite={isFavorite}
                isLoggedIn={Boolean(user)}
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

            <ul className="mt-5 space-y-2.5">
              {TRUST_POINTS.map(({ icon: Icon, title, body }) => (
                <li
                  key={title}
                  className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2/60 px-3.5 py-3"
                >
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-brand-600 shadow-sm dark:text-brand-400">
                    <Icon size={15} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-content">
                      {title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                      {body}
                    </span>
                  </span>
                </li>
              ))}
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
                <ProductCard
                  key={item.id}
                  product={item}
                  isFavorite={favoriteIds.has(item.id)}
                  isLoggedIn={Boolean(user)}
                />
              ))}
            </div>
          </section>
        )}

        {relatedError && (
          <p role="alert" className="alert alert-warning mt-8">
            Related products could not be loaded right now.
          </p>
        )}
      </div>

      <ProductBuyBar product={cartProduct} />
      <SiteFooter />
    </main>
  );
}
