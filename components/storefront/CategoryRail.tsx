import Link from "next/link";

import { buildCatalogHref, type CatalogQuery } from "@/lib/utils/catalog";
import { formatNumber } from "@/lib/utils/format";
import type { CategoryRow } from "@/types/database";

function CountPill({
  count,
  active,
}: {
  count: number;
  active: boolean;
}) {
  return (
    <span
      className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none ${
        active
          ? "bg-white/20 text-white"
          : "bg-surface-2 text-subtle group-hover/chip:text-muted"
      }`}
    >
      {formatNumber(count)}
    </span>
  );
}

export default function CategoryRail({
  categories,
  query,
  counts,
  totalCount,
}: {
  categories: CategoryRow[];
  query: CatalogQuery;
  counts: Record<string, number>;
  totalCount: number;
}) {
  const allActive = !query.category;

  return (
    <div className="sticky top-[calc(4rem_+_env(safe-area-inset-top))] z-30 -mx-4 border-y border-line/70 bg-canvas/90 px-4 py-2.5 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <nav
        aria-label="Product categories"
        className="hide-scrollbar flex snap-x snap-mandatory items-center gap-2 overflow-x-auto overscroll-x-contain scroll-px-4 pb-0.5"
      >
        <Link
          href={buildCatalogHref(query, { category: "" })}
          aria-current={allActive ? "page" : undefined}
          className={`group/chip chip snap-start ${
            allActive ? "chip-active" : ""
          }`}
        >
          All products
          <CountPill count={totalCount} active={allActive} />
        </Link>

        {categories.map((item) => {
          const active = item.slug === query.category;

          return (
            <Link
              key={item.id}
              href={buildCatalogHref(query, { category: item.slug })}
              aria-current={active ? "page" : undefined}
              className={`group/chip chip snap-start ${active ? "chip-active" : ""}`}
            >
              {item.name}
              <CountPill count={counts[item.slug] ?? 0} active={active} />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
