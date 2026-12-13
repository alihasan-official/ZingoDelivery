import DeliveryAreaSelector, {
  type DeliveryAreaZone,
} from "@/components/storefront/DeliveryAreaSelector";
import SearchBar from "@/components/storefront/SearchBar";
import type { CatalogQuery } from "@/lib/utils/catalog";

/**
 * Storefront top block: the full-width "Deliver to" card from the
 * reference design plus the live search field. Stacks on phones and
 * becomes one row on tablets/desktop so it stays compact while sticky.
 */
export default function HomeTopBar({
  query,
  zones,
}: {
  query: CatalogQuery;
  zones: DeliveryAreaZone[];
}) {
  return (
    <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-[70] border-b border-line/60 bg-canvas/95 backdrop-blur-xl">
      <div className="container-page flex flex-col gap-3 py-3 md:grid md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] md:items-center md:gap-4">
        <DeliveryAreaSelector zones={zones} />
        <div className="min-w-0">
          <SearchBar query={query} />
        </div>
      </div>
    </div>
  );
}
