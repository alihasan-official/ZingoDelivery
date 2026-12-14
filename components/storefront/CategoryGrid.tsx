import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronRight, LayoutGrid } from "lucide-react";

import SectionHeader from "@/components/storefront/SectionHeader";
import {
  categoryChildren,
  categoryPath,
  topLevelCategories,
} from "@/lib/catalog/categories";
import { categoryIcon } from "@/lib/storefront/categoryIcons";
import { buildCatalogHref, type CatalogQuery } from "@/lib/utils/catalog";
import { formatNumber } from "@/lib/utils/format";
import type { CategoryRow } from "@/types/database";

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
  imageUrl,
  icon: Icon,
  compact,
}: {
  href: string;
  label: string;
  count: number;
  active: boolean;
  tone: string;
  imageUrl: string | null;
  icon: LucideIcon;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group relative flex min-h-[104px] flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl px-2 py-3 text-center transition duration-200 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-soft ${
        imageUrl ? "bg-slate-900" : tone
      } ${
        active
          ? "ring-2 ring-brand-700 ring-offset-2 ring-offset-canvas dark:ring-brand-400"
          : ""
      }`}
    >
      {imageUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition duration-500 [@media(hover:hover)]:group-hover:scale-105"
          />
          <span className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/25 to-transparent" />
        </>
      ) : (
        <Icon
          size={compact ? 22 : 27}
          strokeWidth={1.7}
          aria-hidden="true"
          className="relative shrink-0 text-brand-700 transition [@media(hover:hover)]:group-hover:scale-105 dark:text-brand-300"
        />
      )}
      <span
        className={`relative line-clamp-2 text-[11px] font-extrabold leading-tight min-[380px]:text-xs ${
          imageUrl ? "mt-auto text-white" : "text-ink dark:text-brand-50"
        }`}
      >
        {label}
      </span>
      <span
        className={`relative text-[9px] font-semibold ${
          imageUrl ? "text-white/80" : "text-muted"
        }`}
      >
        {formatNumber(count)} item{count === 1 ? "" : "s"}
      </span>
    </Link>
  );
}

/**
 * Visual category navigation directly under the delivery/search card.
 * The first grid is always the live root-level categories; selecting one
 * drills into its children, so any depth of hierarchy is reachable without
 * hardcoded category names. Filtering stays on the existing `?category=`
 * query.
 */
export default function CategoryGrid({
  categories,
  counts,
  query,
  title = "Shop by category",
  subtitle = null,
}: {
  categories: CategoryRow[];
  counts: Record<string, number>;
  query: CatalogQuery;
  title?: string;
  subtitle?: string | null;
}) {
  if (categories.length === 0) {
    return null;
  }

  const roots = topLevelCategories(categories);
  const activeCategory = categories.find(
    (category) => category.slug === query.category,
  );
  const activePath = activeCategory
    ? categoryPath(categories, activeCategory.id)
    : [];
  const activeParent = activeCategory?.parent_id
    ? categories.find((category) => category.id === activeCategory.parent_id)
    : null;
  const children = activeCategory
    ? categoryChildren(categories, activeCategory.id)
    : [];
  const childTiles =
    children.length > 0
      ? children
      : activeParent
        ? categoryChildren(categories, activeParent.id).filter(
            (category) => category.id !== activeCategory?.id,
          )
        : [];
  const childHeading =
    children.length > 0
      ? `Browse ${activeCategory?.name ?? "subcategories"}`
      : activeParent
        ? `More in ${activeParent.name}`
        : "";

  return (
    <section aria-label="Shop by category" className="container-page pt-5">
      <SectionHeader
        title={title}
        subtitle={subtitle}
        actionHref="#catalog"
        actionLabel="View all"
      />

      {activeCategory && activePath.length > 1 && (
        <nav
          aria-label="Category breadcrumb"
          className="mb-2.5 flex min-w-0 flex-wrap items-center gap-1 text-[11px] text-subtle"
        >
          <Link
            href={`${buildCatalogHref(query, { category: "" })}#catalog`}
            className="font-semibold text-muted transition hover:text-brand-700 dark:hover:text-brand-300"
          >
            All categories
          </Link>
          {activePath.map((category, index) => {
            const isLast = index === activePath.length - 1;
            return (
              <span
                key={category.id}
                className="inline-flex min-w-0 items-center gap-1"
              >
                <ChevronRight
                  size={11}
                  className="shrink-0 text-line"
                  aria-hidden="true"
                />
                {isLast ? (
                  <span className="truncate text-muted">{category.name}</span>
                ) : (
                  <Link
                    href={`${buildCatalogHref(query, { category: category.slug })}#catalog`}
                    className="truncate transition hover:text-brand-700 dark:hover:text-brand-300"
                  >
                    {category.name}
                  </Link>
                )}
              </span>
            );
          })}
        </nav>
      )}

      <div className="grid grid-cols-4 gap-2.5 sm:gap-3 lg:grid-cols-8">
        {roots.map((category, index) => (
          <CategoryTile
            key={category.id}
            href={`${buildCatalogHref(query, { category: category.slug })}#catalog`}
            label={category.name}
            count={counts[category.id] ?? 0}
            active={
              query.category === category.slug ||
              activePath[0]?.id === category.id
            }
            tone={TILE_TONES[index % TILE_TONES.length]}
            imageUrl={category.image_url}
            icon={categoryIcon(category.slug, category.name)}
          />
        ))}
      </div>

      {activeCategory && childTiles.length > 0 && (
        <div className="mt-4 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-black text-content">
              <LayoutGrid size={13} aria-hidden="true" />
              {childHeading}
            </p>
            <Link
              href={`${buildCatalogHref(query, { category: activeCategory.slug })}#catalog`}
              className="text-[11px] font-bold text-brand-700 hover:underline dark:text-brand-300"
            >
              View {activeCategory.name}
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {childTiles.map((category, index) => (
              <CategoryTile
                key={category.id}
                compact
                href={`${buildCatalogHref(query, { category: category.slug })}#catalog`}
                label={category.name}
                count={counts[category.id] ?? 0}
                active={query.category === category.slug}
                tone={TILE_TONES[(index + 2) % TILE_TONES.length]}
                imageUrl={category.image_url}
                icon={categoryIcon(category.slug, category.name)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
