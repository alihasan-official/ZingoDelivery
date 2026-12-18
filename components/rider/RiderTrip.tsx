"use client";

import {
  AlertTriangle,
  Banknote,
  Bike,
  Check,
  Clock3,
  Lock,
  MapPin,
  Navigation,
  Phone,
  Store,
  Truck,
} from "lucide-react";
import { useRef, useState, useTransition } from "react";

import { completeTripStop, recordTripStopException } from "@/app/rider/actions";
import { emptyFormState } from "@/lib/forms/types";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { RiderTrip as RiderTripPayload, RiderTripStop } from "@/types/database";

function fallbackUuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function newCompletionKey(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return fallbackUuid();
}

function mapHref(stop: RiderTripStop): string {
  if (stop.lat !== null && stop.lng !== null) {
    return `https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`;
  }
  const query = stop.address ?? stop.label;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function StopCompleteButton({
  stop,
  onDone,
  onError,
  getKey,
}: {
  stop: RiderTripStop;
  onDone: (message: string) => void;
  onError: (message: string) => void;
  getKey: (stopId: string) => string;
}) {
  const [pending, startTransition] = useTransition();

  if (stop.status === "completed") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white">
        <Check size={14} aria-hidden="true" />
        Done
      </span>
    );
  }

  if (stop.locked_reason) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold text-muted ring-1 ring-inset ring-line">
        <Lock size={13} aria-hidden="true" />
        Locked
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          try {
            const form = new FormData();
            form.set("stop_id", stop.id);
            form.set("completion_key", getKey(stop.id));
            const result = await completeTripStop(emptyFormState, form);
            if (result.error) {
              onError(result.error);
              return;
            }
            onDone(result.success ?? "Stop completed.");
          } catch {
            onError(
              "Could not reach the server. Check your connection — tapping again is safe.",
            );
          }
        });
      }}
      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Check size={16} aria-hidden="true" />
      {pending
        ? "Saving…"
        : stop.kind === "pickup"
          ? "Collected"
          : "Delivered + COD"}
    </button>
  );
}

function StopExceptionForm({
  stop,
  onDone,
  onError,
}: {
  stop: RiderTripStop;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  const options =
    stop.kind === "pickup"
      ? [
          ["supplier_closed", "Supplier/shop closed"],
          ["wrong_pin", "Wrong pin / cannot find place"],
          ["failed", "Could not collect"],
        ]
      : [
          ["wrong_pin", "Wrong pin / cannot find place"],
          ["customer_unavailable", "Customer unavailable"],
          ["failed", "Could not deliver"],
        ];

  return (
    <details className="w-full rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/20">
      <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
        <AlertTriangle size={13} aria-hidden="true" />
        Can’t complete this stop?
      </summary>
      <form
        className="mt-2 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          form.set("stop_id", stop.id);
          startTransition(async () => {
            try {
              const result = await recordTripStopException(emptyFormState, form);
              if (result.error) {
                onError(result.error);
                return;
              }
              onDone(result.success ?? "Issue recorded.");
            } catch {
              onError("Could not reach the server. Check your connection.");
            }
          });
        }}
      >
        <select
          name="exception_type"
          required
          defaultValue={options[0]?.[0]}
          className="min-h-10 rounded-lg border border-line bg-surface px-2 text-xs font-bold text-content"
          aria-label="What went wrong"
        >
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          name="detail"
          maxLength={300}
          placeholder="Optional note for admin"
          className="min-h-10 flex-1 rounded-lg border border-line bg-surface px-2.5 text-xs text-content"
          aria-label="Optional note"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-10 rounded-lg bg-amber-700 px-3 text-xs font-black text-white transition hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Saving…" : "Report & continue"}
        </button>
      </form>
    </details>
  );
}

export default function RiderTrip({
  trip,
  onChanged,
  onError,
}: {
  trip: RiderTripPayload;
  onChanged: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const keysRef = useRef<Map<string, string>>(new Map());
  const getKey = (stopId: string): string => {
    const existing = keysRef.current.get(stopId);
    if (existing) {
      return existing;
    }
    const created = newCompletionKey();
    keysRef.current.set(stopId, created);
    return created;
  };

  const completedCount = trip.stops.filter(
    (stop) => stop.status === "completed",
  ).length;

  return (
    <article className="rounded-3xl border border-brand-300 bg-surface p-4 shadow-soft dark:border-brand-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-black tracking-tight text-content">
            <Bike size={17} aria-hidden="true" />
            Active trip · {trip.zone_name}
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/40 dark:text-brand-300 dark:ring-brand-900">
              {trip.status}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted">
            {trip.orders.map((order) => order.order_number).join(" + ")} ·{" "}
            {completedCount}/{trip.stops.length} stops done
            {trip.estimated_duration_min !== null &&
              ` · ~${formatNumber(trip.estimated_duration_min)} min route`}
          </p>
        </div>
        <div className="shrink-0 rounded-xl bg-emerald-50 px-3 py-2 text-right ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:ring-emerald-900">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            Trip payout
          </p>
          <p className="text-base font-black text-emerald-900 dark:text-emerald-300">
            {formatBdt(trip.total_payout)}
          </p>
          <p className="text-[11px] text-muted">
            COD to collect {formatBdt(trip.total_cod_remaining)}
          </p>
        </div>
      </div>

      {error && (
        <p
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          role="alert"
        >
          {error}
        </p>
      )}

      <ol className="mt-4 space-y-2.5">
        {trip.stops.map((stop) => {
          const completed = stop.status === "completed";
          const failed = stop.status === "failed" || stop.status === "skipped";
          const terminal = completed || failed;
          const isDelivery = stop.kind === "delivery";
          return (
            <li
              key={stop.id}
              className={`rounded-2xl border px-3.5 py-3 ${
                completed
                  ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/20"
                  : failed
                    ? "border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/20"
                    : stop.is_next
                    ? "border-brand-300 bg-brand-50 dark:border-brand-900 dark:bg-brand-950/40"
                    : "border-line bg-surface-2/60"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                      completed
                        ? "bg-emerald-600 text-white"
                        : isDelivery
                          ? "bg-content text-canvas"
                          : "bg-brand-700 text-white"
                    }`}
                    aria-hidden="true"
                  >
                    {completed ? (
                      <Check size={14} />
                    ) : (
                      <span className="inline-flex items-center gap-0.5">
                        {isDelivery ? (
                          <Truck size={13} />
                        ) : stop.stop_key === "origin" ? (
                          <Store size={13} />
                        ) : (
                          <MapPin size={13} />
                        )}
                        {stop.sequence > 0 ? stop.sequence : ""}
                      </span>
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Stop {stop.sequence > 0 ? stop.sequence : "–"} ·{" "}
                      {isDelivery ? "Deliver" : "Pickup"}
                      {stop.is_next && !completed && (
                        <span className="ml-1.5 rounded-full bg-brand-600 px-1.5 py-px text-[9px] font-black normal-case tracking-normal text-white">
                          Next
                        </span>
                      )}
                      {failed && (
                        <span className="ml-1.5 rounded-full bg-red-600 px-1.5 py-px text-[9px] font-black normal-case tracking-normal text-white">
                          Issue reported
                        </span>
                      )}
                      {stop.eta_minutes !== null && !completed && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 normal-case tracking-normal">
                          <Clock3 size={11} aria-hidden="true" />~
                          {formatNumber(stop.eta_minutes)} min
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-content">
                      {stop.label}
                    </p>
                    {(stop.address || stop.area) && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted">
                        {stop.address ?? stop.area}
                      </p>
                    )}
                    {stop.orders.map((order) => (
                      <p
                        key={order.order_id}
                        className="mt-1 text-[11px] font-bold text-brand-700 dark:text-brand-300"
                      >
                        {order.order_number}
                        {order.items.length > 0 &&
                          ` · ${order.items
                            .map((item) => `${item.name} ×${formatNumber(item.quantity)}`)
                            .join(", ")}`}
                      </p>
                    ))}
                    {stop.locked_reason && !completed && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        <Lock size={12} aria-hidden="true" />
                        {stop.locked_reason}
                      </p>
                    )}
                    {isDelivery && stop.cod_amount !== null && !completed && (
                      <p className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-black text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
                        <Banknote size={12} aria-hidden="true" />
                        Collect {formatBdt(stop.cod_amount)} COD
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {!terminal && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <StopCompleteButton
                    stop={stop}
                    getKey={getKey}
                    onDone={(message) => {
                      setError(null);
                      onChanged(message);
                    }}
                    onError={(message) => {
                      setError(message);
                      onError(message);
                    }}
                  />
                  <a
                    href={mapHref(stop)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-content hover:bg-surface-2"
                  >
                    <Navigation size={14} aria-hidden="true" />
                    Navigate
                  </a>
                  {stop.phone && (
                    <a
                      href={`tel:${stop.phone}`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-content hover:bg-surface-2"
                    >
                      <Phone size={14} aria-hidden="true" />
                      Call
                    </a>
                  )}
                  {!stop.locked_reason && (
                    <StopExceptionForm
                      stop={stop}
                      onDone={(message) => {
                        setError(null);
                        onChanged(message);
                      }}
                      onError={(message) => {
                        setError(message);
                        onError(message);
                      }}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </article>
  );
}
