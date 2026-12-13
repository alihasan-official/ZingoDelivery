export default function AdminLoading() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="h-8 w-52 animate-pulse rounded-lg bg-surface-2" />
      <div className="mt-3 h-4 w-72 max-w-full animate-pulse rounded bg-surface-2" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-2xl border border-line bg-surface-2"
          />
        ))}
      </div>
      <div className="mt-4 h-64 animate-pulse rounded-2xl border border-line bg-surface-2" />
    </main>
  );
}
