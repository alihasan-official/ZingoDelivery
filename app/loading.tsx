export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-surface-2" />
      <div className="mt-3 h-4 w-80 max-w-full animate-pulse rounded bg-surface-2" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-44 animate-pulse rounded-2xl border border-line bg-surface-2"
          />
        ))}
      </div>
    </main>
  );
}
