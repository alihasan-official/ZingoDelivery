"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Keep the failure visible for diagnostics without leaking details.
    document.title = "Something went wrong · ZingoDelivery";
    void error;
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <h1 className="text-2xl font-black tracking-tight text-content">
        Something went wrong
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        This page could not be loaded. Your orders and deliveries are not
        affected — please retry, and contact Zingo support if it keeps
        happening.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center rounded-xl bg-brand-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-brand-800"
        >
          Try again
        </button>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-5 text-sm font-bold text-content shadow-sm transition hover:bg-surface-2"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
