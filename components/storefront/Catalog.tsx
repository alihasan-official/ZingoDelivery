import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpNarrowWide,
  Clock3,
  ShoppingBasket,
} from "lucide-react";
import Link from "next/link";

import CategoryRail from "@/components/storefront/CategoryRail";
import ProductCard from "@/components/storefront/ProductCard";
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

function sortProducts(
  products: PublicProductViewRow[],
  sort: SortKey,
): PublicProductViewRow[] {
  return [...products].sort((a, b) => {
    if (sort === "price_asc") {
      return Number(a.selling_price) - Number(b.selling_price);
    }
    if (sort === "price_desc") {
      return Number(b.selling_price) - Number(a.selling_price);
    }
    return b.created_at.localeCompare(a.created_at);
  });
}

export default async function Catalog({
  categories,
  query,
}: {
  categories: CategoryRow[];
  query: CatalogQuery;
}) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_products_view")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(300);

  const allProducts = data ?? [];
  const needle = query.q.toLowerCase();
  const filtered = allProducts.filter((product) => {
    const categoryMatch = query.category
      ? product.category_slug === query.category
      : true;
    const textMatch = needle
      ? `${product.name} ${product.category_name ?? ""}`
          .toLowerCase()
          .includes(needle)
      : true;

    return categoryMatch && textMatch;
  });
  const products = sortProducts(filtered, query.sort);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Favorites are additive: without migration 011 this simply returns empty.
  let favoriteIds = new Set<string>();
  if (user) {
    const { data: favoriteRows } = await supabase
      .from("product_favorites")
      .select("product_id")
      .eq("user_id", user.id);
    favoriteIds = new Set((favoriteRows ?? []).map((row) => row.product_id));
  }

  const counts = allProducts.reduce<Record<string, number>>(
    (accumulator, product) => {
      if (product.category_slug) {
        accumulator[product.category_slug] =
          (accumulator[product.category_slug] ?? 0) + 1;
      }
      return accumulator;
    },
    {},
  );

  const activeCategory = categories.find(
    (item) => item.slug === query.category,
  );
  const hasFilters = Boolean(query.q || query.category);

  return (
    <>
      {categories.length > 0 && (
        <CategoryRail
          categories={categories}
          query={query}
          counts={counts}
          totalCount={allProducts.length}
        />
      )}

      <div className="pt-6 sm:pt-7">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">The aisle</p>
            <h2 className="title-1 mt-1.5 text-content">
              {query.q
                ? "Search results"
                : activeCategory
                  ? activeCategory.name
                  : "All products"}
            </h2>
            <p className="mt-1 text-xs text-subtle">
              {formatNumber(products.length)} item
              {products.length === 1 ? "" : "s"}
              {query.q ? ` matching “${query.q}”` : ""}
              {!query.q && activeCategory ? " in this category" : ""}
            </p>
          </div>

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
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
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

        {error && (
          <p role="alert" className="alert alert-error mb-4">
            The catalog could not be loaded right now. Refresh the page to try
            again.
          </p>
        )}

        {error ? null : products.length === 0 ? (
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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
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
      </div>
    </>
  );
}
