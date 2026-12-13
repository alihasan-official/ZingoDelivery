export default function RiderLoading() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-surface-2" />
      <div className="mt-3 h-4 w-72 max-w-full animate-pulse rounded bg-surface-2" />
      <div className="mt-6 space-y-4">
        <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface-2" />
        <div className="h-44 animate-pulse rounded-2xl border border-line bg-surface-2" />
        <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface-2" />
      </div>
    </main>
  );
}
