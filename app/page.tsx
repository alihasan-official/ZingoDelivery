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

async function fetchCategoryCounts(
  supabase: SupabaseClient,
  categories: CategoryRow[],
): Promise<{ counts: Record<string, number>; total: number }> {
  const results = await Promise.all([
    supabase
      .from("public_products_view")
      .select("*", { count: "exact", head: true }),
    ...categories.map((category) =>
      supabase
        .from("public_products_view")
        .select("*", { count: "exact", head: true })
        .eq("category_slug", category.slug),
    ),
  ]);
  const counts: Record<string, number> = {};
  categories.forEach((category, index) => {
    counts[category.slug] = results[index + 1]?.count ?? 0;
  });
  return { counts, total: results[0]?.count ?? 0 };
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

  const countsResult = await fetchCategoryCounts(supabase, categories);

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
        counts={countsResult.counts}
        totalCount={countsResult.total}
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
