export default function ProductLoading() {
  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-canvas pb-28 lg:pb-16">
      <div className="container-page pt-5 sm:pt-6">
        <div
          role="status"
          aria-label="Loading product"
          className="flex items-center gap-2"
        >
          <span className="sr-only">Loading product…</span>
          <div className="skeleton h-3 w-10" />
          <div className="skeleton h-3 w-20" />
          <div className="skeleton h-3 w-28" />
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-2 lg:gap-10">
          <div className="skeleton aspect-square self-start rounded-4xl" />

          <div aria-hidden="true">
            <div className="skeleton h-2.5 w-20" />
            <div className="skeleton mt-3 h-10 w-4/5" />
            <div className="skeleton mt-3 h-3 w-24" />
            <div className="skeleton mt-6 h-10 w-32" />
            <div className="skeleton mt-6 h-12 w-full rounded-full sm:w-56" />
            <div className="skeleton mt-6 h-28 w-full rounded-3xl" />
            <div className="mt-5 space-y-2.5">
              <div className="skeleton h-16 w-full rounded-2xl" />
              <div className="skeleton h-16 w-full rounded-2xl" />
              <div className="skeleton h-16 w-full rounded-2xl" />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
