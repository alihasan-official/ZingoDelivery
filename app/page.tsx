import { Flame, Heart, Shuffle, Tag } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import Catalog from "@/components/storefront/Catalog";
import CatalogSkeleton from "@/components/storefront/CatalogSkeleton";
import BuyAgainRail from "@/components/storefront/BuyAgainRail";
import CategoryGrid from "@/components/storefront/CategoryGrid";
import HomeTopBar from "@/components/storefront/HomeTopBar";
import ProductRail from "@/components/storefront/ProductRail";
import ReviewsStrip, {
  type ReviewStripItem,
} from "@/components/storefront/ReviewsStrip";
import SiteFooter from "@/components/storefront/SiteFooter";
import StickyCartBar from "@/components/storefront/StickyCartBar";
import { createClient } from "@/lib/supabase/server";
import { buildCatalogHref, normalizeCatalogQuery } from "@/lib/utils/catalog";
import { categoryIcon } from "@/lib/storefront/categoryIcons";
import type {
  CategoryRow,
  PublicProductViewRow,
  ZoneRow,
} from "@/types/database";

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

async function fetchBestSellers(
  supabase: SupabaseClient,
): Promise<PublicProductViewRow[]> {
  const { data: bestSellerIds } = await supabase.rpc("get_best_seller_ids", {
    p_limit: 8,
  });
  if (!bestSellerIds || bestSellerIds.length === 0) {
    return [];
  }
  const { data: bestSellerRows } = await supabase
    .from("public_products_view")
    .select("*")
    .in("id", bestSellerIds)
    .eq("status", "published")
    .gt("available_stock", 0);
  const bestRank = new Map(bestSellerIds.map((id, index) => [id, index]));
  return (bestSellerRows ?? []).sort(
    (a, b) => (bestRank.get(a.id) ?? 99) - (bestRank.get(b.id) ?? 99),
  );
}

async function fetchEssentials(
  supabase: SupabaseClient,
): Promise<PublicProductViewRow[]> {
  const { data: essentialRows } = await supabase
    .from("public_products_view")
    .select("*")
    .eq("status", "published")
    .gt("available_stock", 0)
    .lte("selling_price", 200)
    .order("selling_price", { ascending: true })
    .limit(8);
  return essentialRows ?? [];
}

async function fetchSurprisePicks(
  supabase: SupabaseClient,
): Promise<PublicProductViewRow[]> {
  const { data: pool } = await supabase
    .from("public_products_view")
    .select("*")
    .eq("status", "published")
    .gt("available_stock", 0)
    .order("created_at", { ascending: false })
    .limit(40);
  const shuffled = [...(pool ?? [])];
  // Fisher–Yates shuffle on the server-rendered pool.
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = temp;
  }
  return shuffled.slice(0, 8);
}

async function fetchCategoryRows(
  supabase: SupabaseClient,
  categories: CategoryRow[],
): Promise<{ category: CategoryRow; products: PublicProductViewRow[] }[]> {
  const featured = categories.slice(0, 2);
  const results = await Promise.all(
    featured.map((category) =>
      supabase
        .from("public_products_view")
        .select("*")
        .eq("status", "published")
        .gt("available_stock", 0)
        .eq("category_slug", category.slug)
        .order("created_at", { ascending: false })
        .limit(8),
    ),
  );
  return featured.map((category, index) => ({
    category,
    products: results[index]?.data ?? [],
  }));
}

async function fetchUserRails(
  supabase: SupabaseClient,
  userId: string,
): Promise<{
  buyAgain: PublicProductViewRow[];
  favorites: PublicProductViewRow[];
}> {
  const [recentOrdersResult, favoriteRowsResult] = await Promise.all([
    supabase
      .from("orders")
      .select("id")
      .eq("customer_id", userId)
      .order("created_at", { ascending: false })
      .limit(5),
    // Favorites rail (additive: empty until migration 011 is applied).
    supabase
      .from("product_favorites")
      .select("product_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  let buyAgain: PublicProductViewRow[] = [];
  const orderIds = (recentOrdersResult.data ?? []).map((order) => order.id);
  if (orderIds.length > 0) {
    const { data: recentItems } = await supabase
      .from("order_items")
      .select("product_id")
      .in("order_id", orderIds);
    const productIds = [
      ...new Set(
        (recentItems ?? [])
          .map((item) => item.product_id)
          .filter((value): value is string => typeof value === "string"),
      ),
    ];
    if (productIds.length > 0) {
      const { data: productRows } = await supabase
        .from("public_products_view")
        .select("*")
        .in("id", productIds)
        .eq("status", "published")
        .gt("available_stock", 0);
      const rank = new Map(productIds.map((id, index) => [id, index]));
      buyAgain = (productRows ?? [])
        .sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99))
        .slice(0, 8);
    }
  }

  let favorites: PublicProductViewRow[] = [];
  const favoriteIds = (favoriteRowsResult.data ?? []).map(
    (row) => row.product_id,
  );
  if (favoriteIds.length > 0) {
    const { data: favoriteProductRows } = await supabase
      .from("public_products_view")
      .select("*")
      .in("id", favoriteIds)
      .eq("status", "published");
    const favoriteRank = new Map(favoriteIds.map((id, index) => [id, index]));
    favorites = (favoriteProductRows ?? []).sort(
      (a, b) => (favoriteRank.get(a.id) ?? 99) - (favoriteRank.get(b.id) ?? 99),
    );
  }

  return { buyAgain, favorites };
}

async function fetchReviews(
  supabase: SupabaseClient,
  currentUserId: string | null,
): Promise<ReviewStripItem[]> {
  // order_reviews RLS only exposes a customer's own reviews to them
  // (all reviews to admins), so anonymous/other-customer sessions get
  // an empty strip, which simply does not render.
  let reviewsQuery = supabase
    .from("order_reviews")
    .select("id, overall_rating, comment, created_at")
    .not("comment", "is", null)
    .gte("overall_rating", 4)
    .order("created_at", { ascending: false })
    .limit(8);
  if (currentUserId) {
    reviewsQuery = reviewsQuery.neq("customer_id", currentUserId);
  }
  const { data, error } = await reviewsQuery;
  if (error) {
    return [];
  }
  return (data ?? []).filter(
    (row): row is ReviewStripItem =>
      typeof row.comment === "string" && row.comment.trim().length > 0,
  );
}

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
  const isFiltered =
    Boolean(query.q) ||
    Boolean(query.category) ||
    query.sort !== "newest" ||
    query.page > 1;

  const supabase = await createClient();
  const userPromise = supabase.auth.getUser();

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

  // Kick off every independent fetch before awaiting any of them so the
  // home screen is not a sequential waterfall.
  const countsPromise = fetchCategoryCounts(supabase, categories);
  const bestSellersPromise = isFiltered
    ? Promise.resolve([] as PublicProductViewRow[])
    : fetchBestSellers(supabase);
  const essentialsPromise = isFiltered
    ? Promise.resolve([] as PublicProductViewRow[])
    : fetchEssentials(supabase);
  const surprisePromise = isFiltered
    ? Promise.resolve([] as PublicProductViewRow[])
    : fetchSurprisePicks(supabase);
  const categoryRowsPromise = isFiltered
    ? Promise.resolve([])
    : fetchCategoryRows(supabase, categories);

  const {
    data: { user },
  } = await userPromise;

  const reviewsPromise = isFiltered
    ? Promise.resolve([] as ReviewStripItem[])
    : fetchReviews(supabase, user?.id ?? null);

  const [countsResult, bestSellerProducts, essentialProducts, surpriseProducts, categoryRows, reviews, userRails] =
    await Promise.all([
      countsPromise,
      bestSellersPromise,
      essentialsPromise,
      surprisePromise,
      categoryRowsPromise,
      reviewsPromise,
      user && !isFiltered
        ? fetchUserRails(supabase, user.id)
        : Promise.resolve({
            buyAgain: [] as PublicProductViewRow[],
            favorites: [] as PublicProductViewRow[],
          }),
    ]);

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

      {!isFiltered && (
        <>
          <BuyAgainRail products={userRails.buyAgain} />

          <ProductRail
            eyebrow="Trending"
            eyebrowIcon={Flame}
            title="Popular right now"
            titleId="popular-now"
            badgeLabel="Popular"
            products={bestSellerProducts}
          />

          <ProductRail
            eyebrow="Favorites"
            eyebrowIcon={Heart}
            title="Saved for later"
            titleId="favorites"
            products={userRails.favorites}
          />

          <ProductRail
            eyebrow="Surprise me"
            eyebrowIcon={Shuffle}
            title="Quick picks for you"
            titleId="quick-picks"
            products={surpriseProducts}
          />

          {categoryRows.map(({ category, products }) => (
            <ProductRail
              key={category.id}
              eyebrow="From the aisle"
              eyebrowIcon={categoryIcon(category.slug, category.name)}
              title={category.name}
              titleId={`category-${category.slug}`}
              linkHref={buildCatalogHref(query, { category: category.slug })}
              linkLabel="View all"
              products={products}
            />
          ))}

          <ProductRail
            eyebrow="Everyday essentials"
            eyebrowIcon={Tag}
            title="Under ৳200"
            titleId="essentials"
            products={essentialProducts}
          />
        </>
      )}

      <div className="container-page">
        <Suspense
          key={`${query.q}|${query.category}|${query.sort}|${query.page}`}
          fallback={<CatalogSkeleton />}
        >
          <Catalog categories={categories} query={query} />
        </Suspense>
      </div>

      {!isFiltered && <ReviewsStrip reviews={reviews} />}

      <SiteFooter />
      <StickyCartBar />
    </main>
  );
}
