export default function RiderLoading() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4" aria-busy="true">
      <div className="h-3 w-28 animate-pulse rounded bg-surface-2" />
      <div className="mt-2 h-8 w-56 animate-pulse rounded-lg bg-surface-2" />
      <div className="mt-3 h-4 w-72 max-w-full animate-pulse rounded bg-surface-2" />

      <div className="mt-4 h-28 animate-pulse rounded-3xl border border-line bg-surface-2" />

      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="h-20 animate-pulse rounded-2xl border border-line bg-surface-2" />
        <div className="h-20 animate-pulse rounded-2xl border border-line bg-surface-2" />
        <div className="h-20 animate-pulse rounded-2xl border border-line bg-surface-2" />
      </div>

      <div className="mt-4 space-y-3">
        <div className="h-40 animate-pulse rounded-3xl border border-line bg-surface-2" />
        <div className="h-40 animate-pulse rounded-3xl border border-line bg-surface-2" />
      </div>
      <span className="sr-only">Loading your deliveries…</span>
    </main>
  );
}
