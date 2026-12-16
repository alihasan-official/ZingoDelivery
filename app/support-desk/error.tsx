"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";

import { adminButtonSecondary, adminCard } from "@/lib/ui/admin";

export default function SupportDeskError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className={`${adminCard} p-6 text-center`} role="alert">
      <AlertTriangle className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
      <h1 className="mt-3 text-lg font-black text-content">
        Support desk hit a snag
      </h1>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">
        {error.message || "Some support data could not be loaded."}
      </p>
      <button type="button" onClick={reset} className={`${adminButtonSecondary} mt-4`}>
        <RotateCcw size={15} aria-hidden="true" />
        Try again
      </button>
    </div>
  );
}
