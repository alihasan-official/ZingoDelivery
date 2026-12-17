"use client";

import Link from "next/link";

export default function AdminError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <h1 className="text-2xl font-black tracking-tight text-content">
        Could not load this admin page
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        The page hit a problem while loading its data. Retry to reload it,
        or return to the admin dashboard.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center rounded-xl bg-brand-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
        >
          Try again
        </button>
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-5 text-sm font-bold text-content shadow-sm transition hover:bg-surface-2"
        >
          Admin dashboard
        </Link>
      </div>
    </main>
  );
}
