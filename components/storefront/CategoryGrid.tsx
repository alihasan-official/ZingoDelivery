import { LayoutGrid } from "lucide-react";
import Link from "next/link";

import { buildCatalogHref, type CatalogQuery } from "@/lib/utils/catalog";
import { categoryIcon } from "@/lib/storefront/categoryIcons";
import { formatNumber } from "@/lib/utils/format";
import type { CategoryRow } from "@/types/database";

function CategoryTile({
  href,
  label,
  count,
  active,
  icon: Icon,
}: {
  href: string;
  label: string;
  count: number;
  active: boolean;
  icon: typeof LayoutGrid;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group flex w-[104px] shrink-0 snap-start flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-center transition sm:w-auto sm:min-w-[104px] ${
        active
          ? "border-brand-600 bg-brand-600 text-white shadow-glow"
          : "border-line bg-surface text-content shadow-sm hover:border-brand-300 hover:shadow-soft dark:hover:border-brand-800"
      } md:shrink`}
    >
      <span
        className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition ${
          active
            ? "bg-white/20 text-white"
            : "bg-surface-2 text-brand-700 group-hover:bg-brand-50 dark:text-brand-300 dark:group-hover:bg-brand-950/60"
        }`}
      >
        <Icon size={19} aria-hidden="true" />
      </span>
      <span className="line-clamp-1 w-full text-xs font-bold leading-tight">
        {label}
      </span>
      <span
        className={`text-[10px] font-semibold ${
          active ? "text-white/80" : "text-subtle"
        }`}
      >
        {formatNumber(count)} item{count === 1 ? "" : "s"}
      </span>
    </Link>
  );
}

/**
 * Visual category strip directly under the sticky top bar. Tiles are
 * built from the live categories table (icon is presentational, mapped
 * from the category name/slug) and filter the catalog in place via the
 * existing `?category=` query — no new routes or backend changes.
 */
export default function CategoryGrid({
  categories,
  counts,
  totalCount,
  query,
}: {
  categories: CategoryRow[];
  counts: Record<string, number>;
  totalCount: number;
  query: CatalogQuery;
}) {
  if (categories.length === 0) {
    return null;
  }

  return (
    <section aria-label="Shop by category" className="container-page pt-4">
      <div className="hide-scrollbar -mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-4 pb-1 sm:mx-0 sm:px-0 md:flex-wrap md:overflow-visible">
        <CategoryTile
          href={buildCatalogHref(query, { category: "" })}
          label="All products"
          count={totalCount}
          active={!query.category}
          icon={LayoutGrid}
        />
        {categories.map((category) => (
          <CategoryTile
            key={category.id}
            href={buildCatalogHref(query, { category: category.slug })}
            label={category.name}
            count={counts[category.slug] ?? 0}
            active={query.category === category.slug}
            icon={categoryIcon(category.slug, category.name)}
          />
        ))}
      </div>
    </section>
  );
}
