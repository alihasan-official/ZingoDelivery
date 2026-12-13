import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpNarrowWide,
  Clock3,
  ShoppingBasket,
} from "lucide-react";
import Link from "next/link";

import ProductCard from "@/components/storefront/ProductCard";
import SectionHeader from "@/components/storefront/SectionHeader";
import { createClient } from "@/lib/supabase/server";
import {
  buildCatalogHref,
  type CatalogQuery,
  type SortKey,
} from "@/lib/utils/catalog";
import { formatNumber } from "@/lib/utils/format";
import type { CategoryRow, PublicProductViewRow } from "@/types/database";

const SORT_OPTIONS: {
  key: SortKey;
  label: string;
  shortLabel: string;
  icon: typeof Clock3;
}[] = [
  { key: "newest", label: "Newest first", shortLabel: "Newest", icon: Clock3 },
  {
    key: "price_asc",
    label: "Price: low to high",
    shortLabel: "Price ↑",
    icon: ArrowUpNarrowWide,
  },
  {
    key: "price_desc",
    label: "Price: high to low",
    shortLabel: "Price ↓",
    icon: ArrowDownWideNarrow,
  },
];

const PAGE_SIZE = 24;
const PREVIEW_SIZE = 6;

export default async function Catalog({
  categories,
  query,
}: {
  categories: CategoryRow[];
  query: CatalogQuery;
}) {
  const supabase = await createClient();
  // Start the auth lookup alongside the product query instead of after it.
  const userPromise = supabase.auth.getUser();

  // Server-side filter/sort/pagination (previously fetched 300 rows and
  // filtered in memory, silently dropping anything beyond the cap).
  const needle = query.q.trim();
  const safeNeedle = needle.replace(/[%_,()]/g, "").trim();
  const activeCategory = categories.find(
    (item) => item.slug === query.category,
  );
  // The default home view is a short "Popular products" preview; filters,
  // sorting, page 2+, or an explicit ?view=all switch to the full catalog.
  const isPopularSection =
    !query.q && !activeCategory && query.view !== "all";
  const isPreview =
    isPopularSection && query.sort === "newest" && query.page === 1;
  const pageSize = isPreview ? PREVIEW_SIZE : PAGE_SIZE;
  const rangeStart = isPreview ? 0 : (query.page - 1) * PAGE_SIZE;
  const rangeEnd = rangeStart + pageSize - 1;

  let productsQuery = supabase
    .from("public_products_view")
    .select("*", { count: "exact" });
  if (query.category) {
    productsQuery = productsQuery.eq("category_slug", query.category);
  }
  if (safeNeedle) {
    productsQuery = productsQuery.or(
      `name.ilike.%${safeNeedle}%,category_name.ilike.%${safeNeedle}%`,
    );
  }
  if (query.sort === "price_asc") {
    productsQuery = productsQuery.order("selling_price", { ascending: true });
  } else if (query.sort === "price_desc") {
    productsQuery = productsQuery.order("selling_price", { ascending: false });
  } else {
    productsQuery = productsQuery.order("created_at", { ascending: false });
  }
  const {
    data,
    count: filteredTotal,
    error,
  } = await productsQuery.range(rangeStart, rangeEnd);
  const products: PublicProductViewRow[] = data ?? [];
  let resultTotal = filteredTotal ?? products.length;
  let totalPages = Math.max(1, Math.ceil(resultTotal / PAGE_SIZE));
  let pageOutOfRange =
    query.page > totalPages && resultTotal > 0 && products.length === 0;
  let catalogError = error;

  // PostgREST rejects extreme page offsets with an error instead of an
  // empty page. Distinguish "page beyond the last" from a real failure
  // with a cheap head count so the shopper gets a way back.
  if (error && query.page > 1) {
    let countQuery = supabase
      .from("public_products_view")
      .select("*", { count: "exact", head: true });
    if (query.category) {
      countQuery = countQuery.eq("category_slug", query.category);
    }
    if (safeNeedle) {
      countQuery = countQuery.or(
        `name.ilike.%${safeNeedle}%,category_name.ilike.%${safeNeedle}%`,
      );
    }
    const { count: fallbackTotal, error: countError } = await countQuery;
    if (!countError && fallbackTotal !== null && fallbackTotal > 0) {
      resultTotal = fallbackTotal;
      totalPages = Math.max(1, Math.ceil(fallbackTotal / PAGE_SIZE));
      if (query.page > totalPages) {
        pageOutOfRange = true;
        catalogError = null;
      }
    }
  }

  const {
    data: { user },
  } = await userPromise;

  // Favorites are additive: without migration 011 this simply returns empty.
  let favoriteIds = new Set<string>();
  if (user) {
    const { data: favoriteRows } = await supabase
      .from("product_favorites")
      .select("product_id")
      .eq("user_id", user.id);
    favoriteIds = new Set((favoriteRows ?? []).map((row) => row.product_id));
  }

  const hasFilters = Boolean(query.q || query.category);
  const sectionTitle = query.q
    ? "Search results"
    : activeCategory
      ? activeCategory.name
      : query.view === "all"
        ? "All products"
        : "Popular products";
  const seeAllHref =
    isPopularSection && resultTotal > 0
      ? `${buildCatalogHref(query, { view: "all", page: 1 })}#catalog`
      : undefined;

  return (
    <>
      <div className="pt-6 sm:pt-7">
        <SectionHeader
          title={sectionTitle}
          actionHref={seeAllHref}
          actionLabel="See all"
        />

        {!isPreview && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-subtle">
              {formatNumber(resultTotal)} item
              {resultTotal === 1 ? "" : "s"}
              {query.q ? ` matching “${query.q}”` : ""}
              {!query.q && activeCategory ? " in this category" : ""}
            </p>

            <div
              role="group"
              aria-label="Sort products"
              className="inline-flex items-center gap-0.5 rounded-full border border-line bg-surface p-1 shadow-sm"
            >
              {SORT_OPTIONS.map(({ key, label, shortLabel, icon: Icon }) => {
                const active = query.sort === key;

                return (
                  <Link
                    key={key}
                    href={buildCatalogHref(query, { sort: key })}
                    aria-label={label}
                    aria-current={active ? "true" : undefined}
                    className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-content text-surface shadow-sm"
                        : "text-muted hover:bg-surface-2 hover:text-content"
                    }`}
                  >
                    <Icon size={13} aria-hidden="true" />
                    <span className="hidden sm:inline">{shortLabel}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
        {catalogError && (
          <p role="alert" className="alert alert-error mb-4">
            The catalog could not be loaded right now. Refresh the page to try
            again.
          </p>
        )}

        {catalogError ? null : pageOutOfRange ? (
          <div className="card rounded-3xl border-dashed px-6 py-16 text-center">
            <span className="icon-tile mx-auto h-14 w-14 rounded-2xl">
              <ShoppingBasket size={24} aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-bold text-content">
              Page {query.page} is beyond the last page
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              There {resultTotal === 1 ? "is" : "are"}{" "}
              {formatNumber(resultTotal)} matching item
              {resultTotal === 1 ? "" : "s"} across {formatNumber(totalPages)}{" "}
              page{totalPages === 1 ? "" : "s"}.
            </p>
            <Link
              href={buildCatalogHref(query, { page: totalPages })}
              className="btn btn-md btn-primary mt-5"
            >
              Go to last page
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : products.length === 0 ? (
          <div className="card rounded-3xl border-dashed px-6 py-16 text-center">
            <span className="icon-tile mx-auto h-14 w-14 rounded-2xl">
              <ShoppingBasket size={24} aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-bold text-content">
              {hasFilters ? "No products found" : "Catalog coming soon"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              {query.q
                ? `Nothing matched “${query.q}”. Try a shorter word or browse a category.`
                : query.category
                  ? "This category is empty right now. Try another aisle."
                  : "The storefront is being stocked up. Check back shortly."}
            </p>
            {hasFilters && (
              <Link href="/" className="btn btn-md btn-primary mt-5">
                Clear filters
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4 xl:grid-cols-5">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorite={favoriteIds.has(product.id)}
                isLoggedIn={Boolean(user)}
              />
            ))}
          </div>
        )}

        {totalPages > 1 && !isPreview && (
          <nav
            aria-label="Catalog pages"
            className="mt-8 flex items-center justify-between gap-3"
          >
            <p className="text-xs text-subtle">
              Page {Math.min(query.page, totalPages)} of {totalPages}
            </p>
            <div className="flex gap-2">
              {query.page > 1 ? (
                <Link
                  href={buildCatalogHref(query, {
                    page: pageOutOfRange
                      ? totalPages
                      : Math.max(1, query.page - 1),
                  })}
                  className="btn btn-md btn-secondary"
                >
                  Previous
                </Link>
              ) : (
                <span className="btn btn-md btn-secondary cursor-not-allowed opacity-50">
                  Previous
                </span>
              )}
              {query.page < totalPages ? (
                <Link
                  href={buildCatalogHref(query, { page: query.page + 1 })}
                  className="btn btn-md btn-secondary"
                >
                  Next
                </Link>
              ) : (
                <span className="btn btn-md btn-secondary cursor-not-allowed opacity-50">
                  Next
                </span>
              )}
            </div>
          </nav>
        )}
      </div>
    </>
  );
}
