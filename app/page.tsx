import {
  ArrowRight,
  Bike,
  MapPin,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import ProductCard from "@/components/storefront/ProductCard";
import StickyCartBar from "@/components/storefront/StickyCartBar";
import { createClient } from "@/lib/supabase/server";
import { formatBdt, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = {
  title: "ZingoDelivery · Chittagong groceries delivered",
  description:
    "Order household essentials and fresh groceries across Chittagong. Cash on delivery, transparent BDT pricing, no cards.",
};

type SortKey = "newest" | "price_asc" | "price_desc";

function parseSort(value: string | undefined): SortKey {
  if (value === "price_asc" || value === "price_desc") {
    return value;
  }

  return "newest";
}

function buildHref(
  base: { q: string; category: string; sort: SortKey },
  patch: Partial<{ q: string; category: string; sort: SortKey }>,
): string {
  const params = new URLSearchParams();
  const next = { ...base, ...patch };

  if (next.q) {
    params.set("q", next.q);
  }
  if (next.category) {
    params.set("category", next.category);
  }
  if (next.sort !== "newest") {
    params.set("sort", next.sort);
  }

  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export default async function StorefrontHome({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    sort?: string;
  }>;
}) {
  const { q = "", category = "", sort: sortParam } = await searchParams;
  const search = q.trim();
  const sort = parseSort(sortParam);
  const supabase = await createClient();

  const [categoriesResult, productsResult, zonesResult] = await Promise.all([
    supabase
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("public_products_view")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("zones")
      .select("name, min_order_amount, free_delivery_min")
      .eq("is_open", true),
  ]);

  const categories = categoriesResult.data ?? [];
  const openZones = zonesResult.data ?? [];
  const allProducts = productsResult.data ?? [];
  const loadFailed =
    Boolean(categoriesResult.error) ||
    Boolean(productsResult.error) ||
    Boolean(zonesResult.error);

  const needle = search.toLowerCase();
  const filtered = allProducts.filter((product) => {
    const categoryMatch = category
      ? product.category_slug === category
      : true;
    const textMatch = needle
      ? `${product.name} ${product.category_name ?? ""}`
          .toLowerCase()
          .includes(needle)
      : true;

    return categoryMatch && textMatch;
  });

  const products = [...filtered].sort((a, b) => {
    if (sort === "price_asc") {
      return Number(a.selling_price) - Number(b.selling_price);
    }
    if (sort === "price_desc") {
      return Number(b.selling_price) - Number(a.selling_price);
    }
    return b.created_at.localeCompare(a.created_at);
  });

  const activeCategory = categories.find((item) => item.slug === category);
  const deliveryFloor = openZones.length
    ? Math.min(...openZones.map((zone) => Number(zone.min_order_amount)))
    : null;
  const base = { q: search, category, sort };

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-slate-50 pb-32">
      <section className="border-b border-brand-100 bg-gradient-to-b from-brand-50 via-white to-slate-50">
        <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-10 sm:pt-14">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-brand-700 shadow-sm">
            <Bike size={13} aria-hidden="true" />
            Chittagong · Cash on delivery
          </span>

          <h1 className="mt-4 max-w-2xl text-3xl font-black leading-tight tracking-tight text-slate-900 sm:text-5xl">
            Everyday essentials,{" "}
            <span className="text-brand-600">at your doorstep.</span>
          </h1>
          <p className="mt-3 max-w-xl text-sm text-slate-600 sm:text-base">
            Fresh groceries and household basics from Chittagong shops. Pay in
            cash when the rider arrives — no cards, no surprises.
          </p>

          <form
            action="/"
            method="get"
            className="mt-6 flex w-full max-w-xl items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100"
          >
            <span className="pl-2 text-slate-400">
              <Search size={18} aria-hidden="true" />
            </span>
            <input
              type="search"
              name="q"
              defaultValue={search}
              maxLength={80}
              placeholder="Search rice, oil, eggs…"
              aria-label="Search products"
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400"
            />
            {category && <input type="hidden" name="category" value={category} />}
            {sort !== "newest" && (
              <input type="hidden" name="sort" value={sort} />
            )}
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
            >
              Search
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Wallet size={14} className="text-brand-600" aria-hidden="true" />
              Cash on delivery
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={14} className="text-brand-600" aria-hidden="true" />
              {formatNumber(openZones.length)} zones open
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck
                size={14}
                className="text-brand-600"
                aria-hidden="true"
              />
              Prices in BDT (৳)
            </span>
            {deliveryFloor !== null && (
              <span>
                Orders from{" "}
                <strong className="text-slate-900">
                  {formatBdt(deliveryFloor)}
                </strong>
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-4 pt-6">
        {categories.length > 0 && (
          <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <Link
              href={buildHref(base, { category: "" })}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                category
                  ? "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
                  : "border-brand-600 bg-brand-600 text-white shadow-sm"
              }`}
            >
              All products
            </Link>
            {categories.map((item) => {
              const active = item.slug === category;
              return (
                <Link
                  key={item.id}
                  href={buildHref(base, { category: item.slug })}
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                      : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
                  }`}
                >
                  {item.name}
                </Link>
              );
            })}
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 sm:text-xl">
              {activeCategory ? activeCategory.name : "All products"}
            </h2>
            <p className="text-xs text-slate-500">
              {formatNumber(products.length)} item
              {products.length === 1 ? "" : "s"}
              {search ? ` matching “${search}”` : ""}
            </p>
          </div>

          <div className="flex items-center gap-1 text-xs">
            <span className="mr-1 font-semibold text-slate-500">Sort</span>
            {(
              [
                ["newest", "Newest"],
                ["price_asc", "Price ↑"],
                ["price_desc", "Price ↓"],
              ] as const
            ).map(([key, label]) => (
              <Link
                key={key}
                href={buildHref(base, { sort: key })}
                className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                  sort === key
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-200"
                }`}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>

        {loadFailed && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            The catalog could not be loaded right now. Refresh the page to try
            again.
          </p>
        )}

        {products.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <p className="text-base font-bold text-slate-900">
              {search || category ? "No products found" : "Catalog coming soon"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              {search || category
                ? "Try a different search or browse all categories."
                : "The storefront is being stocked up. Check back shortly."}
            </p>
            {(search || category) && (
              <Link
                href="/"
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
              >
                Clear filters
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>

      <StickyCartBar />
    </main>
  );
}
