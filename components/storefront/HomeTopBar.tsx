import { ShieldCheck, Tag, Wallet } from "lucide-react";

import DeliveryAreaSelector, {
  type DeliveryAreaZone,
} from "@/components/storefront/DeliveryAreaSelector";
import SearchBar from "@/components/storefront/SearchBar";
import type { CatalogQuery } from "@/lib/utils/catalog";

/**
 * Compact sticky storefront bar replacing the old marketing hero:
 * delivery-area selector, live search, and two functional trust badges.
 * Sticks under the navbar so search/area stay reachable while scrolling.
 */
export default function HomeTopBar({
  query,
  zones,
}: {
  query: CatalogQuery;
  zones: DeliveryAreaZone[];
}) {
  const hasFreeDelivery = zones.some(
    (zone) => zone.is_open && zone.free_delivery_min !== null,
  );

  return (
    <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-[70] border-b border-line/70 bg-canvas/90 backdrop-blur-xl">
      <div className="container-page flex flex-col gap-2 py-2.5 md:flex-row md:items-center md:gap-4">
        <div className="flex items-center justify-between gap-3 md:justify-start">
          <DeliveryAreaSelector zones={zones} />
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-brand-700 dark:text-brand-300 md:hidden">
            <Wallet size={13} aria-hidden="true" />
            Cash on delivery
          </span>
        </div>

        <div className="min-w-0 flex-1 md:max-w-xl">
          <SearchBar query={query} />
        </div>

        <div className="ml-auto hidden shrink-0 items-center gap-4 text-[11px] font-bold text-muted md:flex">
          <span className="inline-flex items-center gap-1.5">
            <Wallet
              size={14}
              className="text-brand-600 dark:text-brand-400"
              aria-hidden="true"
            />
            Cash on delivery
          </span>
          {hasFreeDelivery && (
            <span className="inline-flex items-center gap-1.5">
              <Tag
                size={14}
                className="text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              Free delivery in select areas
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck
              size={14}
              className="text-brand-600 dark:text-brand-400"
              aria-hidden="true"
            />
            Prices in BDT
          </span>
        </div>
      </div>
    </div>
  );
}
