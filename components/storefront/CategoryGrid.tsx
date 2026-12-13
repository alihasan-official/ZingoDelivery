import Link from "next/link";

import SectionHeader from "@/components/storefront/SectionHeader";
import { buildCatalogHref, type CatalogQuery } from "@/lib/utils/catalog";
import { categoryIcon } from "@/lib/storefront/categoryIcons";
import { formatNumber } from "@/lib/utils/format";
import type { CategoryRow } from "@/types/database";
import type { LucideIcon } from "lucide-react";

/**
 * Pastel tile tones lifted from the reference design. Classes are written
 * literally so Tailwind keeps them in the build. Each category gets a
 * stable tone from its position in the live categories table.
 */
const TILE_TONES = [
  "bg-[#e9f4ec] dark:bg-[#10251c]",
  "bg-[#f6f3e4] dark:bg-[#242218]",
  "bg-[#e8eff8] dark:bg-[#151f2a]",
  "bg-[#fbe9e2] dark:bg-[#2a1c18]",
  "bg-[#f9efe3] dark:bg-[#271f16]",
  "bg-[#e5f3f1] dark:bg-[#112421]",
  "bg-[#f8e9e6] dark:bg-[#2a1917]",
  "bg-[#ececf7] dark:bg-[#1b1b2a]",
] as const;

function CategoryTile({
  href,
  label,
  count,
  active,
  tone,
  icon: Icon,
}: {
  href: string;
  label: string;
  count: number;
  active: boolean;
  tone: string;
  icon: LucideIcon;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-2xl px-2 py-3 text-center transition duration-200 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-soft ${tone} ${
        active
          ? "ring-2 ring-brand-700 ring-offset-2 ring-offset-canvas dark:ring-brand-400"
          : ""
      }`}
    >
      <Icon
        size={27}
        strokeWidth={1.7}
        aria-hidden="true"
        className="shrink-0 text-brand-700 transition [@media(hover:hover)]:group-hover:scale-105 dark:text-brand-300"
      />
      <span className="line-clamp-2 text-[11px] font-extrabold leading-tight text-ink dark:text-brand-50 min-[380px]:text-xs">
        {label}
      </span>
      <span className="sr-only">
        {formatNumber(count)} item{count === 1 ? "" : "s"}
      </span>
    </Link>
  );
}

/**
 * Visual category grid directly under the delivery/search card. Tiles are
 * built from the live categories table (icon is presentational, mapped
 * from the category name/slug) and filter the catalog in place via the
 * existing `?category=` query — no new routes or backend changes.
 */
export default function CategoryGrid({
  categories,
  counts,
  query,
}: {
  categories: CategoryRow[];
  counts: Record<string, number>;
  query: CatalogQuery;
}) {
  if (categories.length === 0) {
    return null;
  }

  return (
    <section aria-label="Shop by category" className="container-page pt-5">
      <SectionHeader
        title="Shop by category"
        actionHref="#catalog"
        actionLabel="View all"
      />
      <div className="grid grid-cols-4 gap-2.5 sm:gap-3 lg:grid-cols-8">
        {categories.map((category, index) => (
          <CategoryTile
            key={category.id}
            href={buildCatalogHref(query, { category: category.slug })}
            label={category.name}
            count={counts[category.slug] ?? 0}
            active={query.category === category.slug}
            tone={TILE_TONES[index % TILE_TONES.length]}
            icon={categoryIcon(category.slug, category.name)}
          />
        ))}
      </div>
    </section>
  );
}
