import {
  ArrowRight,
  Bike,
  MapPin,
  Search,
  ShieldCheck,
  ShoppingBasket,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import ProductCard from "@/components/storefront/ProductCard";
import SiteFooter from "@/components/storefront/SiteFooter";
import StickyCartBar from "@/components/storefront/StickyCartBar";
import { createClient } from "@/lib/supabase/server";
import { formatBdt, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = {
  title: "ZingoDelivery · Fresh groceries delivered in Chittagong",
  description:
    "Order fresh groceries and household essentials across Chittagong. Cash on delivery, transparent BDT pricing, no cards.",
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
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-36 sm:pb-32">
      <section className="relative overflow-hidden border-b border-line/70">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
        >
          <div className="absolute -left-28 -top-32 h-80 w-80 rounded-full bg-brand-200/50 blur-3xl dark:bg-brand-900/30" />
          <div className="absolute right-0 top-4 h-72 w-72 rounded-full bg-emerald-100/70 blur-3xl dark:bg-emerald-900/20" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-canvas to-transparent" />
        </div>

        <div className="container-page grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:py-20">
          <div className="animate-fade-up">
            <span className="badge border border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-950/50 dark:text-brand-300">
              <Bike size={13} aria-hidden="true" />
              Chittagong · Cash on delivery
            </span>

            <h1 className="display-1 mt-5 text-content">
              Fresh groceries,{" "}
              <span className="relative inline-block text-brand-600 dark:text-brand-400">
                delivered with care.
                <svg
                  aria-hidden="true"
                  viewBox="0 0 240 10"
                  preserveAspectRatio="none"
                  className="absolute -bottom-1.5 left-0 hidden h-2.5 w-full text-brand-300 dark:text-brand-700 sm:block"
                >
                  <path
                    d="M2 7c40-5 82-6 120-3s76 4 116 1"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>

            <p className="lede mt-5 max-w-xl">
              Hand-picked essentials from trusted Chittagong shops, at your
              door. Pay in cash when it arrives — no cards, no surprises.
            </p>

            <form
              action="/"
              method="get"
              className="mt-7 flex w-full max-w-xl items-center gap-2 rounded-full border border-line bg-surface p-1.5 pl-4 shadow-soft transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-500/10"
            >
              <span className="text-subtle">
                <Search size={18} aria-hidden="true" />
              </span>
              <input
                type="search"
                name="q"
                defaultValue={search}
                maxLength={80}
                placeholder="Search rice, oil, eggs…"
                aria-label="Search products"
                className="min-w-0 flex-1 bg-transparent px-1 py-2 text-base text-content outline-none placeholder:text-subtle"
              />
              {category && (
                <input type="hidden" name="category" value={category} />
              )}
              {sort !== "newest" && (
                <input type="hidden" name="sort" value={sort} />
              )}
              <button
                type="submit"
                className="btn btn-md btn-primary shrink-0 px-5"
              >
                Search
              </button>
            </form>

            <div className="mt-7 grid max-w-xl grid-cols-3 gap-2">
              {[
                {
                  icon: Wallet,
                  label: "Cash on delivery",
                  detail: "Pay at the door",
                },
                {
                  icon: MapPin,
                  label: `${formatNumber(openZones.length)} zones open`,
                  detail: "Across Chittagong",
                },
                {
                  icon: ShieldCheck,
                  label: "No hidden fees",
                  detail: "Prices in BDT",
                },
              ].map(({ icon: Icon, label, detail }) => (
                <div
                  key={label}
                  className="rounded-2xl border border-line bg-surface/70 px-3 py-2.5 backdrop-blur"
                >
                  <Icon
                    size={15}
                    className="text-brand-600 dark:text-brand-400"
                    aria-hidden="true"
                  />
                  <p className="mt-1.5 text-[11px] font-bold leading-tight text-content">
                    {label}
                  </p>
                  <p className="mt-0.5 hidden text-[10px] leading-tight text-subtle sm:block">
                    {detail}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative mx-auto hidden w-full max-w-md lg:block">
            <div className="animate-float">
              <div className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 p-7 text-white shadow-lift">
                <div
                  aria-hidden="true"
                  className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl"
                />
                <div
                  aria-hidden="true"
                  className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-emerald-300/20 blur-3xl"
                />

                <div className="relative">
                  <div className="flex items-center justify-between gap-2">
                    <span className="badge bg-white/15 text-white ring-1 ring-inset ring-white/25">
                      <span
                        className="zingo-live-pulse text-emerald-200"
                        aria-hidden="true"
                      />
                      Live in Chittagong
                    </span>
                    <ShoppingBasket
                      size={22}
                      className="text-white/80"
                      aria-hidden="true"
                    />
                  </div>

                  <p className="mt-9 text-[11px] font-bold uppercase tracking-[0.22em] text-white/70">
                    Zones open now
                  </p>
                  <p className="mt-1 flex items-end gap-2">
                    <span className="text-6xl font-black leading-none tracking-tighter">
                      {formatNumber(openZones.length)}
                    </span>
                    <span className="pb-1.5 text-sm font-semibold leading-tight text-white/80">
                      neighbourhoods
                      <br />
                      covered
                    </span>
                  </p>

                  <div className="mt-7 space-y-2.5 border-t border-white/15 pt-5 text-sm">
                    <div className="flex items-center gap-2">
                      <Wallet
                        size={16}
                        className="text-emerald-200"
                        aria-hidden="true"
                      />
                      <span className="text-white/90">Cash on delivery</span>
                      <span className="ml-auto text-xs font-bold uppercase tracking-wide text-white/70">
                        BDT
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        size={16}
                        className="text-emerald-200"
                        aria-hidden="true"
                      />
                      <span className="text-white/90">
                        Prices locked at checkout
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Bike
                        size={16}
                        className="text-emerald-200"
                        aria-hidden="true"
                      />
                      <span className="text-white/90">
                        Local shops, local riders
                      </span>
                    </div>
                  </div>

                  {deliveryFloor !== null && (
                    <div className="mt-5 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-inset ring-white/15">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/65">
                        Orders from
                      </p>
                      <p className="text-lg font-black">
                        {formatBdt(deliveryFloor)}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="absolute -left-6 top-28 hidden rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-lift backdrop-blur sm:block">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-subtle">
                Riders
              </p>
              <p className="text-sm font-black text-content">Local &amp; fast</p>
            </div>
            <div className="absolute -right-5 bottom-16 hidden rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-lift backdrop-blur sm:block">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-subtle">
                Payment
              </p>
              <p className="text-sm font-black text-content">Cash on arrival</p>
            </div>
          </div>
        </div>
      </section>

      <div className="container-page pt-8 sm:pt-10">
        {categories.length > 0 && (
          <div className="hide-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1">
            <Link
              href={buildHref(base, { category: "" })}
              className={`chip ${category ? "" : "chip-active"}`}
            >
              All products
            </Link>
            {categories.map((item) => {
              const active = item.slug === category;
              return (
                <Link
                  key={item.id}
                  href={buildHref(base, { category: item.slug })}
                  className={`chip ${active ? "chip-active" : ""}`}
                >
                  {item.name}
                </Link>
              );
            })}
          </div>
        )}

        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">The aisle</p>
            <h2 className="title-1 mt-1.5 text-content">
              {activeCategory ? activeCategory.name : "All products"}
            </h2>
            <p className="mt-1 text-xs text-subtle">
              {formatNumber(products.length)} item
              {products.length === 1 ? "" : "s"}
              {search ? ` matching “${search}”` : ""}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 rounded-full border border-line bg-surface p-1 shadow-sm">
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
                className={`inline-flex min-h-10 items-center rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  sort === key
                    ? "bg-content text-surface shadow-sm"
                    : "text-muted hover:bg-surface-2 hover:text-content"
                }`}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>

        {loadFailed && (
          <p role="alert" className="alert alert-error mb-4">
            The catalog could not be loaded right now. Refresh the page to try
            again.
          </p>
        )}

        {products.length === 0 ? (
          <div className="card rounded-3xl border-dashed px-6 py-16 text-center">
            <span className="icon-tile mx-auto h-14 w-14 rounded-2xl">
              <ShoppingBasket size={24} aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-bold text-content">
              {search || category ? "No products found" : "Catalog coming soon"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              {search || category
                ? "Try a different search or browse all categories."
                : "The storefront is being stocked up. Check back shortly."}
            </p>
            {(search || category) && (
              <Link href="/" className="btn btn-md btn-primary mt-5">
                Clear filters
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>

      <SiteFooter />
      <StickyCartBar />
    </main>
  );
}
