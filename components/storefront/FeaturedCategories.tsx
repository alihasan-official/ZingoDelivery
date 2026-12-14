import { ArrowRight } from "lucide-react";
import Link from "next/link";

import SectionHeader from "@/components/storefront/SectionHeader";
import { categoryDisplayPath } from "@/lib/catalog/categories";
import { categoryIcon } from "@/lib/storefront/categoryIcons";
import {
  buildCatalogHref,
  type CatalogQuery,
} from "@/lib/utils/catalog";
import { formatNumber } from "@/lib/utils/format";
import type { CategoryRow } from "@/types/database";
import type { LucideIcon } from "lucide-react";

const TONES = [
  "bg-[#e9f4ec] dark:bg-[#10251c]",
  "bg-[#f6f3e4] dark:bg-[#242218]",
  "bg-[#e8eff8] dark:bg-[#151f2a]",
  "bg-[#fbe9e2] dark:bg-[#2a1c18]",
  "bg-[#f9efe3] dark:bg-[#271f16]",
  "bg-[#e5f3f1] dark:bg-[#112421]",
] as const;

export default function FeaturedCategories({
  categories,
  featured,
  counts,
  query,
  title,
  subtitle,
}: {
  categories: CategoryRow[];
  featured: CategoryRow[];
  counts: Record<string, number>;
  query: CatalogQuery;
  title: string;
  subtitle: string | null;
}) {
  if (featured.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Featured categories"
      className="container-page pt-6"
    >
      <SectionHeader
        title={title}
        subtitle={subtitle}
        actionHref="#catalog"
        actionLabel="Shop all"
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4">
        {featured.map((category, index) => {
          const Icon: LucideIcon = categoryIcon(category.slug, category.name);
          const count = counts[category.id] ?? 0;
          const path = categoryDisplayPath(categories, category.id);

          return (
            <Link
              key={category.id}
              href={`${buildCatalogHref(query, { category: category.slug })}#catalog`}
              className="group relative flex min-h-[148px] flex-col justify-end overflow-hidden rounded-3xl border border-line shadow-sm transition duration-200 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-soft sm:min-h-[180px]"
            >
              {category.image_url ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={category.image_url}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition duration-500 [@media(hover:hover)]:group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/30 to-transparent" />
                </>
              ) : (
                <div
                  className={`absolute inset-0 ${TONES[index % TONES.length]}`}
                >
                  <Icon
                    size={64}
                    strokeWidth={1.2}
                    aria-hidden="true"
                    className="absolute right-3 top-3 text-brand-700/25 dark:text-brand-300/25"
                  />
                </div>
              )}

              <div className="relative mt-auto p-3 sm:p-4">
                <p
                  className={`line-clamp-1 text-[10px] font-bold uppercase tracking-wide ${
                    category.image_url
                      ? "text-white/75"
                      : "text-brand-700/80 dark:text-brand-300"
                  }`}
                >
                  {path}
                </p>
                <p
                  className={`mt-0.5 line-clamp-2 text-sm font-black leading-tight sm:text-base ${
                    category.image_url
                      ? "text-white"
                      : "text-ink dark:text-brand-50"
                  }`}
                >
                  {category.name}
                </p>
                <p
                  className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${
                    category.image_url
                      ? "text-white/85"
                      : "text-muted"
                  }`}
                >
                  {formatNumber(count)} item{count === 1 ? "" : "s"}
                  <ArrowRight
                    size={11}
                    aria-hidden="true"
                    className="transition group-hover:translate-x-0.5"
                  />
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
