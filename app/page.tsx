import type { Metadata } from "next";
import { Suspense } from "react";

import Catalog from "@/components/storefront/Catalog";
import CatalogSkeleton from "@/components/storefront/CatalogSkeleton";
import CategoryGrid from "@/components/storefront/CategoryGrid";
import HomeTopBar from "@/components/storefront/HomeTopBar";
import SiteFooter from "@/components/storefront/SiteFooter";
import StickyCartBar from "@/components/storefront/StickyCartBar";
import { createClient } from "@/lib/supabase/server";
import { normalizeCatalogQuery } from "@/lib/utils/catalog";
import type { CategoryRow, ZoneRow } from "@/types/database";

export const metadata: Metadata = {
  title: "ZingoDelivery · Fresh groceries delivered in Chittagong",
  description:
    "Order fresh groceries and household essentials across Chittagong. Cash on delivery, transparent BDT pricing, no cards.",
};

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

async function fetchCategoryMeta(
  supabase: SupabaseClient,
  categories: CategoryRow[],
): Promise<{ counts: Record<string, number>; images: Record<string, string> }> {
  const [countResults, imagePool] = await Promise.all([
    Promise.all(
      categories.map((category) =>
        supabase
          .from("public_products_view")
          .select("*", { count: "exact", head: true })
          .eq("category_slug", category.slug),
      ),
    ),
    // One pooled read for tile photos: newest imaged product per
    // category becomes its tile image (categories have no image
    // column in the schema). Capped at 1000 rows; any category not
    // reached — or with no imaged product — falls back to its icon.
    supabase
      .from("public_products_view")
      .select("category_slug, image_url")
      .eq("status", "published")
      .not("image_url", "is", null)
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);
  const counts: Record<string, number> = {};
  categories.forEach((category, index) => {
    counts[category.slug] = countResults[index]?.count ?? 0;
  });
  const knownSlugs = new Set(categories.map((category) => category.slug));
  const images: Record<string, string> = {};
  for (const row of imagePool.data ?? []) {
    const slug = row.category_slug;
    const url = row.image_url;
    if (
      typeof slug === "string" &&
      typeof url === "string" &&
      url.length > 0 &&
      knownSlugs.has(slug) &&
      !(slug in images)
    ) {
      images[slug] = url;
    }
  }
  return { counts, images };
}

/**
 * Homepage is deliberately just: sticky top bar (delivery area + live
 * search) → category tiles → the product catalog. No recommendation
 * rails/reviews shelves — shoppers asked for only the products in each
 * category, and dropping the rail queries (best sellers, essentials,
 * shuffle pool, category rows, buy-again/favorites, reviews, plus the
 * auth lookup) leaves three fast parallel reads on this route.
 * Tapping a category filters the catalog in place via `?category=`.
 */
export default async function StorefrontHome({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const query = normalizeCatalogQuery(await searchParams);

  const supabase = await createClient();

  const [categoriesResult, zonesResult] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("zones")
      .select(
        "id, name, areas_description, is_open, min_order_amount, free_delivery_min",
      )
      .order("name", { ascending: true }),
  ]);

  const categories: CategoryRow[] = categoriesResult.data ?? [];
  const zones = (zonesResult.data ?? []) as Pick<
    ZoneRow,
    | "id"
    | "name"
    | "areas_description"
    | "is_open"
    | "min_order_amount"
    | "free_delivery_min"
  >[];
  const shellFailed =
    Boolean(categoriesResult.error) || Boolean(zonesResult.error);

  const categoryMeta = await fetchCategoryMeta(supabase, categories);

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-36 sm:pb-32">
      <h1 className="sr-only">
        ZingoDelivery — fresh groceries delivered in Chittagong
      </h1>

      <HomeTopBar query={query} zones={zones} />

      {shellFailed && (
        <div className="container-page pt-4">
          <p role="alert" className="alert alert-error">
            Some storefront details could not be loaded. Refresh the page to
            try again.
          </p>
        </div>
      )}

      <CategoryGrid
        categories={categories}
        counts={categoryMeta.counts}
        images={categoryMeta.images}
        query={query}
      />

      <div className="container-page">
        <Suspense
          key={`${query.q}|${query.category}|${query.sort}|${query.page}`}
          fallback={<CatalogSkeleton />}
        >
          <Catalog categories={categories} query={query} />
        </Suspense>
      </div>

      <SiteFooter />
      <StickyCartBar />
    </main>
  );
}
