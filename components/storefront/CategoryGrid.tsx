import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import ProductImage from "@/components/storefront/ProductImage";
import { buildCatalogHref, type CatalogQuery } from "@/lib/utils/catalog";
import { categoryIcon } from "@/lib/storefront/categoryIcons";
import { formatNumber } from "@/lib/utils/format";
import type { CategoryRow } from "@/types/database";

function CategoryTile({
  href,
  label,
  count,
  imageUrl,
  active,
  icon: Icon,
}: {
  href: string;
  label: string;
  count: number;
  imageUrl: string | null;
  active: boolean;
  icon: LucideIcon;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={`${label}, ${formatNumber(count)} item${
        count === 1 ? "" : "s"
      }`}
      className={`group flex aspect-[1/1.08] w-full flex-col items-center overflow-hidden rounded-[20px] border p-2.5 text-center transition sm:p-3 ${
        active
          ? "border-brand-600 bg-brand-50 shadow-sm ring-2 ring-brand-500/25 dark:bg-brand-950/50"
          : "border-line bg-surface shadow-sm hover:border-brand-300 hover:shadow-soft dark:hover:border-brand-800"
      }`}
    >
      {/* Image area fills whatever square-card height is left after the
          label: the photo is centered with object-contain at ≤78% of
          the card width, so its aspect ratio is preserved (never
          stretched/cropped) and source sizes normalize across cards. */}
      <span className="flex min-h-0 w-full flex-1 items-center justify-center">
        {imageUrl ? (
          <ProductImage
            src={imageUrl}
            alt=""
            iconSize={32}
            className="max-h-full w-auto max-w-[78%] object-contain transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <span
            className={`flex aspect-square h-full max-w-[78%] items-center justify-center rounded-2xl ${
              active
                ? "bg-white text-brand-700 ring-1 ring-inset ring-brand-200"
                : "bg-surface-2 text-brand-700 dark:text-brand-300"
            }`}
          >
            <Icon className="h-[58%] w-[58%]" aria-hidden="true" />
          </span>
        )}
      </span>

      {/* Fixed two-line label block: one- and two-line names keep every
          card in the row exactly the same height. */}
      <span className="mt-1 block w-full shrink-0 px-0.5">
        <span
          className={`line-clamp-2 min-h-[1.75rem] text-xs font-bold leading-[1.15] ${
            active ? "text-brand-800 dark:text-brand-200" : "text-content"
          }`}
        >
          {label}
        </span>
      </span>
    </Link>
  );
}

/**
 * Three-column category grid under the sticky top bar (fills to 6
 * columns on desktop). Cards are ~square (1:1.08) with a 20px radius;
 * each shows the category's newest product photo centered,
 * object-contain at ≤78% width, falling back to the name-mapped Lucide
 * icon when a category has no imaged product yet. Tiles filter the
 * catalog in place via `?category=` — no new routes, no schema change
 * (categories have no image column; the photo is presentational).
 * Counts ride on the link's aria-label to keep the reference-clean
 * label-under-image layout.
 */
export default function CategoryGrid({
  categories,
  counts,
  images,
  query,
}: {
  categories: CategoryRow[];
  counts: Record<string, number>;
  images: Record<string, string>;
  query: CatalogQuery;
}) {
  if (categories.length === 0) {
    return null;
  }

  return (
    <section aria-label="Shop by category" className="container-page pt-4">
      <div className="grid grid-cols-3 gap-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-6">
        {categories.map((category) => (
          <CategoryTile
            key={category.id}
            href={buildCatalogHref(query, { category: category.slug })}
            label={category.name}
            count={counts[category.slug] ?? 0}
            imageUrl={images[category.slug] ?? null}
            active={query.category === category.slug}
            icon={categoryIcon(category.slug, category.name)}
          />
        ))}
      </div>
    </section>
  );
}
