import type { Metadata } from "next";
import { Suspense } from "react";

import BannerCarousel from "@/components/storefront/BannerCarousel";
import Catalog from "@/components/storefront/Catalog";
import CatalogSkeleton from "@/components/storefront/CatalogSkeleton";
import CategoryGrid from "@/components/storefront/CategoryGrid";
import FeaturedCategories from "@/components/storefront/FeaturedCategories";
import HomeTopBar from "@/components/storefront/HomeTopBar";
import SiteFooter from "@/components/storefront/SiteFooter";
import StickyCartBar from "@/components/storefront/StickyCartBar";
import {
  aggregateCategoryCounts,
  visibleStorefrontCategories,
} from "@/lib/catalog/categories";
import { createClient } from "@/lib/supabase/server";
import { normalizeCatalogQuery } from "@/lib/utils/catalog";
import type {
  CategoryRow,
  StorefrontBannerRow,
  StorefrontSectionRow,
  ZoneRow,
} from "@/types/database";

export const metadata: Metadata = {
  title: "ZingoDelivery · Fresh groceries delivered in Chittagong",
  description:
    "Order fresh groceries and household essentials across Chittagong. Cash on delivery, transparent BDT pricing, no cards.",
};

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

async function fetchDirectCategoryCounts(
  supabase: SupabaseClient,
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};

  const counted = await supabase.rpc("get_storefront_category_counts");
  if (!counted.error) {
    for (const row of counted.data ?? []) {
      counts[row.category_id] = Number(row.product_count);
    }
    return counts;
  }

  // Migration 041 fallback: derive direct counts from the existing view.
  const { data } = await supabase
    .from("public_products_view")
    .select("category_id");
  for (const product of data ?? []) {
    if (!product.category_id) {
      continue;
    }
    counts[product.category_id] = (counts[product.category_id] ?? 0) + 1;
  }
  return counts;
}

function isBannerLive(banner: StorefrontBannerRow, now: number): boolean {
  if (!banner.is_active) {
    return false;
  }
  if (banner.starts_at && Date.parse(banner.starts_at) > now) {
    return false;
  }
  if (banner.ends_at && Date.parse(banner.ends_at) <= now) {
    return false;
  }
  return true;
}

/**
 * Homepage: sticky top block (delivery area + live search), then the
 * admin-ordered storefront sections (banners, featured categories, nested
 * category navigation, catalog). Without configured sections the same
 * blocks render in a safe default order.
 */
export default async function StorefrontHome({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    sort?: string;
    page?: string;
    view?: string;
  }>;
}) {
  const query = normalizeCatalogQuery(await searchParams);

  const supabase = await createClient();

  const [
    categoriesResult,
    zonesResult,
    bannersResult,
    sectionsResult,
    directCounts,
  ] = await Promise.all([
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
    supabase
      .from("storefront_banners")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("storefront_sections")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    fetchDirectCategoryCounts(supabase),
  ]);

  const categories = visibleStorefrontCategories(
    (categoriesResult.data ?? []) as CategoryRow[],
  );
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

  const counts = aggregateCategoryCounts(categories, directCounts);
  const now = Date.now();
  const banners = ((bannersResult.data ?? []) as StorefrontBannerRow[]).filter(
    (banner) => isBannerLive(banner, now),
  );
  const sections = (sectionsResult.data ??
    []) as StorefrontSectionRow[];
  const featured = categories.filter((category) => category.is_featured);

  const catalogNode = (titleOverride?: string, subtitle?: string | null) => (
    <div id="catalog" className="container-page scroll-mt-28">
      <Suspense
        key={`${query.q}|${query.category}|${query.sort}|${query.page}|${query.view}`}
        fallback={<CatalogSkeleton />}
      >
        <Catalog
          categories={categories}
          query={query}
          titleOverride={titleOverride}
          subtitle={subtitle}
        />
      </Suspense>
    </div>
  );

  let catalogRendered = false;

  const sectionNodes = sections.map((section) => {
    switch (section.section_type) {
      case "banner_carousel":
        return banners.length > 0 ? (
          <BannerCarousel key={section.id} banners={banners} />
        ) : null;
      case "featured_categories":
        return (
          <FeaturedCategories
            key={section.id}
            categories={categories}
            featured={featured}
            counts={counts}
            query={query}
            title={section.title}
            subtitle={section.subtitle}
          />
        );
      case "category_grid":
        return (
          <CategoryGrid
            key={section.id}
            categories={categories}
            counts={counts}
            query={query}
            title={section.title}
            subtitle={section.subtitle}
          />
        );
      case "product_rail": {
        if (catalogRendered) {
          return null;
        }
        catalogRendered = true;
        return (
          <div key={section.id}>{catalogNode(section.title, section.subtitle)}</div>
        );
      }
      default:
        return null;
    }
  });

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

      {sections.length > 0 ? (
        <>
          {sectionNodes}
          {!catalogRendered && catalogNode()}
        </>
      ) : (
        <>
          {banners.length > 0 && <BannerCarousel banners={banners} />}
          {featured.length > 0 && (
            <FeaturedCategories
              categories={categories}
              featured={featured}
              counts={counts}
              query={query}
              title="Featured aisles"
              subtitle="Hand-picked categories from the live catalog."
            />
          )}
          <CategoryGrid
            categories={categories}
            counts={counts}
            query={query}
          />
          {catalogNode()}
        </>
      )}

      <SiteFooter />
      <StickyCartBar />
    </main>
  );
}
