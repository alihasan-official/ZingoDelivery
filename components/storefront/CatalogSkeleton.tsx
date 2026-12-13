function ProductCardSkeleton() {
  return (
    <div className="rounded-[22px] border border-line bg-surface p-2.5 shadow-soft">
      <div className="skeleton aspect-[3/2] rounded-2xl" />
      <div className="space-y-2 px-1 pb-1 pt-3">
        <div className="skeleton h-3.5 w-full" />
        <div className="skeleton h-3.5 w-2/3" />
        <div className="skeleton h-2.5 w-16" />
        <div className="flex items-center justify-between gap-2 pt-1.5">
          <div className="skeleton h-5 w-20" />
          <div className="skeleton h-11 w-11 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export default function CatalogSkeleton() {
  return (
    <div role="status" aria-label="Loading products">
      <span className="sr-only">Loading products…</span>

      <div aria-hidden="true" className="pt-6 sm:pt-7">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div className="skeleton h-7 w-48" />
          <div className="skeleton h-5 w-16" />
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, index) => (
            <ProductCardSkeleton key={index} />
          ))}
        </div>
      </div>
    </div>
  );
}
