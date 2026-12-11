const CHIP_WIDTHS = ["w-28", "w-20", "w-24", "w-16", "w-24", "w-20"];

function ProductCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-surface shadow-soft">
      <div className="skeleton aspect-square rounded-none" />
      <div className="space-y-2 p-3 sm:p-3.5">
        <div className="skeleton h-2.5 w-14" />
        <div className="skeleton h-3.5 w-full" />
        <div className="skeleton h-3.5 w-2/3" />
        <div className="skeleton h-3 w-10" />
        <div className="skeleton mt-2 h-5 w-20" />
        <div className="skeleton h-11 w-full rounded-full" />
      </div>
    </div>
  );
}

export default function CatalogSkeleton({
  showRail = true,
}: {
  showRail?: boolean;
}) {
  return (
    <div role="status" aria-label="Loading products">
      <span className="sr-only">Loading products…</span>

      {showRail && (
        <div
          aria-hidden="true"
          className="sticky top-[calc(4rem_+_env(safe-area-inset-top))] z-30 -mx-4 border-y border-line/70 bg-canvas/90 px-4 py-3.5 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
        >
          <div className="flex gap-2 overflow-hidden">
            {CHIP_WIDTHS.map((width, index) => (
              <div
                key={`${width}-${index}`}
                className={`skeleton h-11 shrink-0 rounded-full sm:h-10 ${width}`}
              />
            ))}
          </div>
        </div>
      )}

      <div aria-hidden="true" className="pt-6 sm:pt-7">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="skeleton h-2.5 w-16" />
            <div className="skeleton mt-3 h-7 w-48" />
            <div className="skeleton mt-2 h-3 w-24" />
          </div>
          <div className="skeleton h-12 w-40 rounded-full" />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <ProductCardSkeleton key={index} />
          ))}
        </div>
      </div>
    </div>
  );
}
