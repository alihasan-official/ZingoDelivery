"use client";

import { Power } from "lucide-react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { setAvailability } from "@/app/rider/actions";
import { emptyFormState } from "@/lib/forms/types";

function AvailabilitySwitch({ available }: { available: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-pressed={available}
      aria-label={available ? "Go offline" : "Go online"}
      className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition duration-200 disabled:opacity-60 ${
        available
          ? "bg-emerald-500 shadow-[0_0_0_4px_rgba(16,185,129,0.12)]"
          : "bg-surface-2 ring-1 ring-inset ring-line"
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-6 w-6 rounded-full bg-white shadow-sm transition duration-200 ${
          available ? "translate-x-6" : "translate-x-0"
        }`}
      />
    </button>
  );
}

export default function AvailabilityToggle({
  available,
}: {
  available: boolean;
}) {
  const [state, action] = useActionState(setAvailability, emptyFormState);

  return (
    <form action={action}>
      <input type="hidden" name="available" value={available ? "false" : "true"} />

      <div
        className={`flex items-center justify-between gap-3 rounded-3xl border p-4 shadow-soft transition ${
          available
            ? "border-emerald-200 bg-gradient-to-br from-emerald-50 to-white dark:border-emerald-900 dark:from-emerald-950/50 dark:to-surface"
            : "border-line bg-surface"
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              available
                ? "bg-emerald-600 text-white shadow-glow"
                : "bg-surface-2 text-subtle"
            }`}
          >
            <Power size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-black text-content">
              {available ? "You’re online" : "You’re offline"}
              {available && (
                <span className="zingo-live-pulse text-emerald-500" aria-hidden="true" />
              )}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              {available
                ? "New delivery requests will appear here."
                : "Go online to receive new requests."}
            </p>
          </div>
        </div>

        <AvailabilitySwitch available={available} />
      </div>

      {state.error && (
        <p className="mt-2 text-xs font-medium text-red-700" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
