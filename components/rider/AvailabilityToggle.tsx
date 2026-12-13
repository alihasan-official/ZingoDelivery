"use client";

import { Power } from "lucide-react";
import { useActionState } from "react";

import { setAvailability } from "@/app/rider/actions";
import { emptyFormState } from "@/lib/forms/types";

export default function AvailabilityToggle({
  available,
}: {
  available: boolean;
}) {
  const [state, action] = useActionState(setAvailability, emptyFormState);

  return (
    <form
      action={action}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 shadow-sm ${
        available
          ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40"
          : "border-line bg-surface"
      }`}
    >
      <input type="hidden" name="available" value={available ? "false" : "true"} />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-black text-content">
          <Power
            size={15}
            aria-hidden="true"
            className={available ? "text-emerald-600" : "text-subtle"}
          />
          {available ? "You are on duty" : "You are off duty"}
        </p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
          {available
            ? "Pool orders can be claimed. Turn off duty when you need a break."
            : "New pool orders cannot be claimed. Active deliveries still show above."}
        </p>
      </div>
      <button
        type="submit"
        role="switch"
        aria-checked={available}
        aria-label={available ? "Go off duty" : "Go on duty"}
        className={`relative h-8 w-[52px] shrink-0 rounded-full transition ${
          available ? "bg-emerald-600" : "bg-line"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-1 h-6 w-6 rounded-full bg-surface shadow transition-all ${
            available ? "right-1" : "left-1"
          }`}
        />
      </button>
      {(state.error || state.success) && (
        <p
          role={state.error ? "alert" : "status"}
          className={`w-full text-xs font-semibold ${
            state.error
              ? "text-red-700 dark:text-red-300"
              : "text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {state.error ?? state.success}
        </p>
      )}
    </form>
  );
}
