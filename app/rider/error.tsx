"use client";

import Link from "next/link";

export default function RiderError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <h1 className="text-2xl font-black tracking-tight text-content">
        Could not load your deliveries
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        The rider panel hit a problem. Your assigned deliveries are safe —
        retry to reload them, or head back to the rider home.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center rounded-xl bg-brand-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700"
        >
          Try again
        </button>
        <Link
          href="/rider"
          className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-5 text-sm font-bold text-content shadow-sm transition hover:bg-surface-2"
        >
          Rider home
        </Link>
      </div>
    </main>
  );
}
