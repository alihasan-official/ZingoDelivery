"use client";

import {
  Banknote,
  Bike,
  Clock3,
  MapPin,
  Navigation,
  Package,
  ShieldAlert,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";

import { claimOrder } from "@/app/rider/actions";
import { emptyFormState } from "@/lib/forms/types";
import { estimateMinutesForKm, haversineRoadKm } from "@/lib/delivery/geo";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { RiderPoolOrder } from "@/types/database";

const RESPONSE_SECONDS = 45;
const RING_RADIUS = 19;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function CountdownRing({ remaining }: { remaining: number }) {
  const ratio = Math.max(0, Math.min(1, remaining / RESPONSE_SECONDS));
  const urgent = remaining <= 10;

  return (
    <span
      className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center"
      aria-label={`${remaining} seconds left to respond`}
    >
      <svg viewBox="0 0 44 44" className="h-12 w-12 -rotate-90" aria-hidden="true">
        <circle
          cx="22"
          cy="22"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="4"
          className="stroke-line"
        />
        <circle
          cx="22"
          cy="22"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - ratio)}
          className={`transition-[stroke-dashoffset] duration-1000 ease-linear ${
            urgent ? "stroke-red-500" : "stroke-emerald-500"
          }`}
        />
      </svg>
      <span
        className={`absolute inset-0 flex items-center justify-center text-sm font-black tabular-nums ${
          urgent ? "text-red-600" : "text-content"
        }`}
      >
        {remaining}
      </span>
    </span>
  );
}

export default function NewRequestSheet({
  order,
  onClaimed,
  onClose,
  onExpired,
}: {
  order: RiderPoolOrder;
  onClaimed: (message: string, orderId: string) => void;
  onClose: () => void;
  onExpired: () => void;
}) {
  const [remaining, setRemaining] = useState(RESPONSE_SECONDS);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const acceptRef = useRef<HTMLButtonElement | null>(null);
  const expiredRef = useRef(false);
  const pendingRef = useRef(false);

  pendingRef.current = pending;

  const [riderPoint, setRiderPoint] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => setRiderPoint({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    acceptRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pendingRef.current) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setRemaining((current) => (current <= 1 ? 0 : current - 1));
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (remaining > 0 || expiredRef.current || pending) {
      return;
    }

    expiredRef.current = true;
    onExpired();
  }, [remaining, pending, onExpired]);

  const etaMinutes = estimateMinutesForKm(order.distance_km);
  const previewItems = order.items.slice(0, 4);
  const extraItems = Math.max(0, order.items.length - previewItems.length);
  const distanceFromRiderKm =
    riderPoint && order.delivery_lat != null && order.delivery_lng != null
      ? haversineRoadKm(riderPoint.lat, riderPoint.lng, order.delivery_lat, order.delivery_lng)
      : null;

  const accept = () => {
    setError(null);
    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("order_id", order.id);
        const result = await claimOrder(emptyFormState, form);

        if (result.error) {
          setError(result.error);
          return;
        }

        onClaimed(result.success ?? "Order accepted.", order.id);
      } catch {
        setError(
          "Could not reach the server. Check your connection and try again.",
        );
      }
    });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close delivery request"
        onClick={() => {
          if (!pending) {
            onClose();
          }
        }}
        className="absolute inset-0 bg-brand-950/70 backdrop-blur-sm"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-request-title"
        className="animate-sheet-up relative z-10 flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[2rem] border border-line bg-surface shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 py-3.5 backdrop-blur">
          <div className="min-w-0">
            <p
              id="new-request-title"
              className="text-[10px] font-black uppercase tracking-[0.18em] text-brand-600"
            >
              New delivery request
            </p>
            <p className="mt-0.5 truncate text-lg font-black tracking-tight text-content">
              {order.order_number}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <CountdownRing remaining={remaining} />
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              aria-label="Dismiss request"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-muted transition hover:text-content disabled:opacity-50"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-muted ring-1 ring-inset ring-line">
              <MapPin size={11} aria-hidden="true" />
              {order.zone_name}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-muted ring-1 ring-inset ring-line">
              <Truck size={11} aria-hidden="true" />
              {formatNumber(order.distance_km)} km
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-muted ring-1 ring-inset ring-line">
              <Clock3 size={11} aria-hidden="true" />
              ~{formatNumber(etaMinutes)} min
            </span>
            {distanceFromRiderKm != null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/40 dark:text-brand-200 dark:ring-brand-900">
                <Navigation size={11} aria-hidden="true" />
                {distanceFromRiderKm.toFixed(1)} km from you
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-muted ring-1 ring-inset ring-line">
              <Package size={11} aria-hidden="true" />
              {formatNumber(order.item_count)} item
              {order.item_count === 1 ? "" : "s"}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                You earn
              </p>
              <p className="mt-0.5 text-xl font-black text-emerald-900 dark:text-emerald-300">
                {order.rider_cost > 0 ? formatBdt(order.rider_cost) : "Pending"}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                <Banknote size={11} aria-hidden="true" />
                Collect COD
              </p>
              <p className="mt-0.5 text-xl font-black text-amber-900 dark:text-amber-200">
                {formatBdt(order.total_payable)}
              </p>
            </div>
          </div>

          <section className="mt-4">
            <h3 className="text-[10px] font-black uppercase tracking-wide text-muted">
              Pickup route
            </h3>
            <ol className="mt-2 space-y-2">
              {order.pickup_stops.map((stop, index) => (
                <li
                  key={`${stop.stop_key ?? stop.label}-${index}`}
                  className="flex items-start gap-2.5 rounded-2xl border border-line bg-surface-2/60 px-3 py-2.5"
                >
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[11px] font-black text-white">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-muted">
                      <Truck size={11} aria-hidden="true" />
                      {"Supplier"}
                    </span>
                    <span className="mt-0.5 block truncate text-sm font-bold text-content">
                      {stop.label}
                    </span>
                    {stop.area && (
                      <span className="block truncate text-[11px] text-muted">
                        {stop.area}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-4 rounded-2xl border border-line bg-surface p-3.5 shadow-sm">
            <h3 className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-muted">
              <UserRound size={12} aria-hidden="true" />
              Drop-off
            </h3>
            <p className="mt-1 text-sm font-bold text-content">
              {order.customer_name}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              {order.delivery_address}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a
                href={`tel:${order.customer_phone}`}
                className="inline-flex min-h-9 items-center rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-bold text-content hover:bg-surface-2"
              >
                Call {order.customer_phone}
              </a>
              {order.delivery_lat != null && order.delivery_lng != null && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${order.delivery_lat},${order.delivery_lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-bold text-content hover:bg-surface-2"
                >
                  <MapPin size={12} aria-hidden="true" />
                  Open GPS pin
                </a>
              )}
            </div>
          </section>

          {previewItems.length > 0 && (
            <section className="mt-4">
              <h3 className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-muted">
                <Package size={12} aria-hidden="true" />
                Order summary
              </h3>
              <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface px-3">
                {previewItems.map((item, index) => (
                  <li
                    key={`${item.name}-${index}`}
                    className="flex items-center justify-between gap-3 py-2 text-xs"
                  >
                    <span className="min-w-0 truncate text-content">
                      {item.name}
                    </span>
                    <span className="shrink-0 font-bold text-muted">
                      × {formatNumber(item.quantity)}
                    </span>
                  </li>
                ))}
                {extraItems > 0 && (
                  <li className="py-2 text-center text-[11px] font-bold text-muted">
                    + {formatNumber(extraItems)} more item
                    {extraItems === 1 ? "" : "s"}
                  </li>
                )}
              </ul>
            </section>
          )}

          {error && (
            <p
              className="mt-3 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              role="alert"
            >
              <ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
        </div>

        <div className="safe-bottom border-t border-line bg-surface px-4 pt-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-line bg-surface text-sm font-black text-content transition hover:bg-surface-2 disabled:opacity-60"
            >
              Reject
            </button>
            <button
              ref={acceptRef}
              type="button"
              onClick={accept}
              disabled={pending || remaining === 0}
              className="inline-flex min-h-12 flex-[1.4] items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 text-sm font-black text-white shadow-glow transition hover:bg-brand-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Bike size={18} aria-hidden="true" />
              {pending ? "Accepting…" : "Accept request"}
            </button>
          </div>
          <p className="mt-1.5 text-center text-[10px] leading-relaxed text-subtle">
            Reject only hides this request from your screen. It stays available
            to other riders.
          </p>
        </div>
      </div>
    </div>
  );
}
