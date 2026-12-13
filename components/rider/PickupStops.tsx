"use client";

import { Check, Phone, Store, Truck } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";

import { setPickupStopCompleted } from "@/app/rider/actions";
import { emptyFormState } from "@/lib/forms/types";
import { formatNumber } from "@/lib/utils/format";
import type { RiderPickupStop } from "@/types/database";

function stopSignature(stops: RiderPickupStop[]): string {
  return stops
    .map(
      (stop) =>
        `${stop.stop_key ?? stop.label}:${stop.completed ? "1" : "0"}:${stop.lat ?? ""},${stop.lng ?? ""}:${stop.area ?? ""}:${stop.phone ?? ""}:${stop.items.map((item) => `${item.name}x${item.quantity}`).join(",")}`,
    )
    .join("|");
}

export default function PickupStops({
  stops,
  orderId,
  onStopChanged,
}: {
  stops: RiderPickupStop[];
  /** When set (and stops carry stop_keys), each stop gets a collected checkbox. */
  orderId?: string;
  onStopChanged?: (completed: boolean) => void;
}) {
  const [localStops, setLocalStops] = useState<RiderPickupStop[]>(stops);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const signatureRef = useRef(stopSignature(stops));

  useEffect(() => {
    const next = stopSignature(stops);
    if (next !== signatureRef.current) {
      signatureRef.current = next;
      setLocalStops(stops);
    }
  }, [stops]);

  if (stops.length === 0) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        Pickup details are being prepared by admin. Check item list before
        leaving.
      </div>
    );
  }

  const trackable = Boolean(orderId) && stops.some((stop) => stop.stop_key);
  const trackingPending = Boolean(orderId) && !trackable;

  const toggleStop = (stop: RiderPickupStop, completed: boolean) => {
    if (!orderId || !stop.stop_key) {
      return;
    }

    const previous = localStops;
    setError(null);
    setLocalStops((current) =>
      current.map((entry) =>
        entry.stop_key === stop.stop_key ? { ...entry, completed } : entry,
      ),
    );

    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("order_id", orderId);
        form.set("stop_key", stop.stop_key as string);
        form.set("completed", completed ? "true" : "false");
        const result = await setPickupStopCompleted(emptyFormState, form);
        if (result.error) {
          setLocalStops(previous);
          setError(result.error);
          return;
        }
        onStopChanged?.(completed);
      } catch {
        setLocalStops(previous);
        setError("Could not update this pickup stop. Check your connection and try again.");
      }
    });
  };

  return (
    <div className="space-y-2">
      {trackingPending && (
        <p className="text-[11px] leading-relaxed text-muted">
          Per-stop ticking unlocks once the latest database update is applied.
          Until then, confirm pickup only when every item is with you.
        </p>
      )}
      {localStops.map((stop, index) => {
        const hub = stop.kind === "hub";
        const completed = stop.completed === true;
        return (
          <div
            key={`${stop.kind}-${stop.label}-${index}`}
            className={`rounded-xl border px-3 py-2.5 ${
              completed
                ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40"
                : hub
                  ? "border-brand-200 bg-brand-50 dark:border-brand-900 dark:bg-brand-950/50"
                  : "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                    completed
                      ? "bg-emerald-600 text-white"
                      : hub
                        ? "bg-brand-700 text-white"
                        : "bg-amber-600 text-white"
                  }`}
                  aria-hidden="true"
                >
                  {completed ? <Check size={13} /> : index + 1}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                    {hub ? (
                      <Store size={13} className="text-brand-700" aria-hidden="true" />
                    ) : (
                      <Truck size={13} className="text-amber-700" aria-hidden="true" />
                    )}
                    Stop {index + 1} · {hub ? "Zingo hub" : "Supplier"}
                    {completed && (
                      <span className="rounded-full bg-emerald-600 px-1.5 py-px text-[9px] font-black normal-case tracking-normal text-white">
                        Collected
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-sm font-bold text-content">
                    {stop.label}
                  </p>
                  {stop.area && (
                    <p className="mt-0.5 text-xs text-muted">{stop.area}</p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1.5">
                {!hub && stop.phone && (
                  <a
                    href={`tel:${stop.phone}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-2 text-xs font-bold text-amber-800 ring-1 ring-inset ring-amber-300 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900 dark:hover:bg-amber-900/50"
                  >
                    <Phone size={13} aria-hidden="true" />
                    Call
                  </a>
                )}
                {trackable && stop.stop_key && (
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-surface px-2.5 py-2 text-xs font-bold text-content ring-1 ring-inset ring-line">
                    <input
                      type="checkbox"
                      checked={completed}
                      disabled={pending}
                      onChange={(event) => toggleStop(stop, event.target.checked)}
                      className="h-5 w-5 rounded border-line text-brand-600 focus:ring-brand-500 disabled:opacity-50"
                    />
                    Collected
                  </label>
                )}
              </div>
            </div>

            {stop.items.length > 0 && (
              <ul className="mt-2 space-y-1 pl-8">
                {stop.items.map((item, itemIndex) => (
                  <li
                    key={`${item.name}-${itemIndex}`}
                    className="flex items-center justify-between gap-2 text-xs text-muted"
                  >
                    <span className="min-w-0 truncate">{item.name}</span>
                    <span className="shrink-0 font-semibold">
                      × {formatNumber(item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {error && (
        <p
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}
