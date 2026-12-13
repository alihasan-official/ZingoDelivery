"use client";

import {
  Banknote,
  BellRing,
  Bike,
  Clock3,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  ShieldAlert,
  Truck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { claimOrder, claimTrip, loadRiderDispatch } from "@/app/rider/actions";
import AvailabilityToggle from "@/components/rider/AvailabilityToggle";
import PickupStops from "@/components/rider/PickupStops";
import RiderTripView from "@/components/rider/RiderTrip";
import PushSubscribeButton from "@/components/rider/PushSubscribeButton";
import RiderLiveGps from "@/components/rider/RiderLiveGps";
import { DeliveryForm, PickupForm } from "@/components/rider/RiderOrderActions";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type {
  RiderActiveOrder,
  RiderMyOrdersPayload,
  RiderOpenTrip,
  RiderPoolOrder,
  RiderTrip as RiderTripPayload,
} from "@/types/database";

type Tab = "pool" | "active" | "cash";

type Toast = {
  tone: "error" | "success";
  message: string;
};

function minutesAgo(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return 0;
  }

  return Math.floor(ms / 60000);
}

function ageLabel(iso: string): string {
  const mins = minutesAgo(iso);
  if (mins < 1) {
    return "just now";
  }
  if (mins < 60) {
    return `${mins}m ago`;
  }

  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hours}h ${rem}m ago` : `${hours}h ago`;
}

function mapHref(lat: number | null, lng: number | null, address: string): string {
  if (lat !== null && lng !== null) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    address,
  )}`;
}

function payoutText(riderCost: number): string {
  return riderCost > 0 ? formatBdt(riderCost) : "Pending";
}

function nextActionFor(order: RiderActiveOrder): string {
  switch (order.status) {
    case "ready_for_pickup":
      return "Confirm pickup at the hub";
    case "out_for_delivery":
      return "Collect the cash and complete delivery";
    default:
      return "Wait for the hub to mark it ready";
  }
}

function perKm(order: { rider_cost: number; distance_km: number }): number | null {
  if (order.rider_cost <= 0 || order.distance_km <= 0) {
    return null;
  }
  return Math.round(order.rider_cost / order.distance_km);
}

function perKmText(order: { rider_cost: number; distance_km: number }): string | null {
  const value = perKm(order);
  return value === null ? null : "৳" + formatNumber(value) + "/km";
}

function playNewOrderSound(): void {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) {
      return;
    }
    const ctx = new Ctor();
    const start = ctx.currentTime;
    [880, 1174].forEach((frequency, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.1, start + index * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, start + index * 0.16 + 0.3);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start + index * 0.16);
      oscillator.stop(start + index * 0.16 + 0.32);
    });
    void ctx.resume();
  } catch {
    // Sound is a best-effort alert; vibration + banner still apply.
  }
}

type PoolSort = "waiting" | "payout" | "distance" | "perKm";

function ClaimButton({
  orderId,
  onClaimed,
  onError,
}: {
  orderId: string;
  onClaimed: (message: string, orderId: string) => void;
  onError: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          try {
            const form = new FormData();
            form.set("order_id", orderId);
            const result = await claimOrder({ error: null, success: null }, form);

            if (result.error) {
              onError(result.error);
              return;
            }

            onClaimed(result.success ?? "Order claimed.", orderId);
          } catch {
            onError(
              "Could not reach the server while claiming. Check your connection and try again.",
            );
          }
        });
      }}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Bike size={18} aria-hidden="true" />
      {pending ? "Claiming…" : "Accept Order"}
    </button>
  );
}

function TripClaimButton({
  tripId,
  onClaimed,
  onError,
}: {
  tripId: string;
  onClaimed: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          try {
            const form = new FormData();
            form.set("trip_id", tripId);
            const result = await claimTrip({ error: null, success: null }, form);
            if (result.error) {
              onError(result.error);
              return;
            }
            onClaimed(result.success ?? "Trip claimed.");
          } catch {
            onError(
              "Could not reach the server while claiming the trip. Check your connection and try again.",
            );
          }
        });
      }}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Bike size={18} aria-hidden="true" />
      {pending ? "Claiming trip…" : "Accept Trip"}
    </button>
  );
}

function OpenTripCard({
  trip,
  onClaimed,
  onError,
}: {
  trip: RiderOpenTrip;
  onClaimed: (message: string) => void;
  onError: (message: string) => void;
}) {
  return (
    <article className="rounded-2xl border border-brand-300 bg-surface p-4 shadow-sm dark:border-brand-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-black tracking-tight text-content">
            {trip.orders.map((order) => order.order_number).join(" + ")}
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
              {trip.zone_name}
            </span>
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/40 dark:text-brand-300 dark:ring-brand-900">
              Trip · {formatNumber(trip.order_count)} orders ·{" "}
              {formatNumber(trip.stop_count)} stops
            </span>
          </p>
          <p className="mt-1 text-xs text-muted">
            {ageLabel(trip.created_at)} ·{" "}
            {formatNumber(trip.estimated_distance_km)} km route
            {trip.estimated_duration_min !== null &&
              ` · ~${formatNumber(trip.estimated_duration_min)} min`}
          </p>
          <ul className="mt-2 space-y-1 text-xs text-muted">
            {trip.orders.map((order) => (
              <li key={order.id} className="min-w-0 truncate">
                <span className="font-bold text-content">{order.order_number}</span>{" "}
                · {order.customer_name} — {order.delivery_address} ·{" "}
                {formatNumber(order.pickup_stop_count)} pickup stop
                {order.pickup_stop_count === 1 ? "" : "s"}
              </li>
            ))}
          </ul>
        </div>
        <div className="w-full rounded-xl bg-emerald-50 px-3 py-2 ring-1 ring-inset ring-emerald-200 sm:w-auto sm:min-w-36 sm:text-right dark:bg-emerald-950/40 dark:ring-emerald-900">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            Trip payout
          </p>
          <p className="text-lg font-black text-emerald-900 dark:text-emerald-300">
            {trip.total_payout > 0 ? formatBdt(trip.total_payout) : "Pending"}
          </p>
          <p className="mt-1 border-t border-emerald-200 pt-1 text-[11px] font-semibold text-muted sm:border-0 sm:pt-0 dark:border-emerald-900">
            Collect COD{" "}
            <span className="font-black text-content">{formatBdt(trip.total_cod)}</span>
          </p>
        </div>
      </div>
      <div className="mt-3">
        <TripClaimButton tripId={trip.id} onClaimed={onClaimed} onError={onError} />
      </div>
    </article>
  );
}

function PoolCard({
  order,
  onClaimed,
  onError,
}: {
  order: RiderPoolOrder;
  onClaimed: (message: string, orderId: string) => void;
  onError: (message: string) => void;
}) {
  const age = ageLabel(order.created_at);
  const mins = minutesAgo(order.created_at);
  const urgent = mins >= 10;
  const perKmValue = perKmText(order);
  const firstStop = order.pickup_stops[0] ?? null;

  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black tracking-tight text-content">
              {order.order_number}
            </span>
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
              {order.zone_name}
            </span>
            <OrderStatusPill status={order.status} />
            {urgent && (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900">
                Waiting {age}
              </span>
            )}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <Clock3 size={12} aria-hidden="true" />
              {age}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} aria-hidden="true" />
              {formatNumber(order.distance_km)} km
            </span>
            <span>{formatNumber(order.item_count)} item(s)</span>
          </p>
        </div>

        <div className="w-full rounded-xl bg-emerald-50 px-3 py-2 ring-1 ring-inset ring-emerald-200 sm:w-auto sm:min-w-36 sm:text-right dark:bg-emerald-950/40 dark:ring-emerald-900">
          <div className="flex items-baseline justify-between gap-3 sm:block">
            <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
              You earn
            </p>
            <p
              className={`text-lg font-black ${
                order.rider_cost > 0 ? "text-emerald-900" : "text-amber-700"
              }`}
            >
              {payoutText(order.rider_cost)}
            </p>
          </div>
          <p className="mt-1 border-t border-emerald-200 pt-1 text-[11px] font-semibold text-muted sm:border-0 sm:pt-0 dark:border-emerald-900">
            Collect COD{" "}
            <span className="font-black text-content">
              {formatBdt(order.total_payable)}
            </span>
          </p>
          {perKmValue && (
            <p className="mt-0.5 text-[11px] font-bold text-emerald-700">
              {perKmValue} ·{" "}
              <span className="font-semibold text-muted">earning rate</span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1 font-semibold text-content">
          <MapPin size={12} aria-hidden="true" />
          {formatNumber(order.pickup_stops.length)} pickup stop
          {order.pickup_stops.length === 1 ? "" : "s"}
        </span>
        <span>{formatNumber(order.item_count)} item(s)</span>
        {firstStop && (
          <span className="min-w-0 truncate">
            First: {firstStop.label}
            {firstStop.area ? ` · ${firstStop.area}` : ""}
          </span>
        )}
      </div>

      <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2.5">
        <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
          Drop-off
        </p>
        <p className="mt-1 text-sm font-semibold text-content">
          {order.customer_name}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted">
          {order.delivery_address}
        </p>
      </div>

      <div className="mt-3">
        <ClaimButton
          orderId={order.id}
          onClaimed={onClaimed}
          onError={onError}
        />
      </div>
    </article>
  );
}
function ActiveOrderCard({
  order,
  onChanged,
}: {
  order: RiderActiveOrder;
  onChanged: (message: string) => void;
}) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black tracking-tight text-content">
              {order.order_number}
            </span>
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
              {order.zone_name}
            </span>
            <OrderStatusPill status={order.status} />
          </div>
          <p className="mt-1 text-xs text-muted">
            {formatNumber(order.distance_km)} km · {ageLabel(order.created_at)}
          </p>
          <p className="mt-1 text-[11px] font-bold text-brand-700">
            Next: {nextActionFor(order)}
          </p>
        </div>
        <div className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-right dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            You earn
          </p>
          <p
            className={`text-base font-black ${
              order.rider_cost > 0 ? "text-emerald-900" : "text-amber-700"
            }`}
          >
            {payoutText(order.rider_cost)}
          </p>
          <p className="mt-1 border-t border-emerald-200 pt-1 text-[11px] text-muted dark:border-emerald-900">
            COD{" "}
            <span className="font-bold text-content">
              {formatBdt(order.total_payable)}
            </span>
          </p>
          {perKmText(order) && (
            <p className="mt-0.5 text-[11px] font-bold text-emerald-700">
              {perKmText(order)}
            </p>
          )}
        </div>
      </div>

      <div className="mt-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">
          Pickup checklist
        </p>
        <PickupStops
          stops={order.pickup_stops}
          orderId={order.id}
          onStopChanged={(completed) =>
            onChanged(completed ? "Stop marked as collected." : "Stop unticked.")
          }
        />
      </div>

      <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2.5">
        <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
          Customer
        </p>
        <p className="mt-1 text-sm font-semibold text-content">
          {order.customer_name}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted">
          {order.delivery_address}
        </p>
        {order.delivery_note && (
          <p className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
            Note: {order.delivery_note}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <a
            href={`tel:${order.customer_phone}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-content hover:bg-surface-2"
          >
            <Phone size={14} aria-hidden="true" />
            Call customer
          </a>
          <a
            href={mapHref(order.delivery_lat, order.delivery_lng, order.delivery_address)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-content hover:bg-surface-2"
          >
            <Navigation size={14} aria-hidden="true" />
            Open map
          </a>
        </div>
      </div>

      {order.status === "ready_for_pickup" && (
        <div className="mt-3 rounded-2xl border border-brand-200 bg-brand-50 p-3 dark:border-brand-900 dark:bg-brand-950/50">
          <p className="mb-2 text-xs font-semibold text-brand-900">
            Picked up all items? Start the trip so the customer sees you are on
            the way.
          </p>
          <PickupForm orderId={order.id} onSuccess={() => onChanged("Pickup confirmed. Head to the customer.")} />
        </div>
      )}

      {order.status === "out_for_delivery" && (
        <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="mb-2 text-xs font-semibold text-emerald-900">
            Delivered? Confirm and collect the exact cash amount.
          </p>
          <DeliveryForm
            orderId={order.id}
            total={order.total_payable}
            onSuccess={() =>
              onChanged("Delivery completed. Cash added to your COD ledger.")
            }
          />
        </div>
      )}

      {(order.status === "confirmed" || order.status === "preparing") && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
          <p className="flex items-center gap-1.5 font-semibold">
            <Clock3 size={13} aria-hidden="true" />
            Admin is still preparing this order.
          </p>
          <p className="mt-0.5">
            Review pickup stops now. The pickup button will appear when the
            order is marked ready.
          </p>
        </div>
      )}
    </article>
  );
}
export default function RiderDispatch({
  initialPool,
  initialMine,
  initialOpenTrips = [],
  initialActiveTrip = null,
  riderName,
  initialError,
  isAvailable = true,
  pushPublicKey = "",
}: {
  initialPool: RiderPoolOrder[];
  initialMine: RiderMyOrdersPayload;
  initialOpenTrips?: RiderOpenTrip[];
  initialActiveTrip?: RiderTripPayload | null;
  riderName: string | null;
  initialError: string | null;
  isAvailable?: boolean;
  pushPublicKey?: string;
}) {
  const router = useRouter();
  const activeSectionRef = useRef<HTMLElement | null>(null);
  const [tab, setTab] = useState<Tab>("pool");
  const [pool, setPool] = useState(initialPool);
  const [mine, setMine] = useState(initialMine);
  const [openTrips, setOpenTrips] = useState(initialOpenTrips);
  const [activeTrip, setActiveTrip] = useState<RiderTripPayload | null>(
    initialActiveTrip,
  );
  const [toast, setToast] = useState<Toast | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [poolAlert, setPoolAlert] = useState(0);
  const [sortBy, setSortBy] = useState<PoolSort>("waiting");
  const knownPoolIds = useRef<Set<string>>(new Set(initialPool.map((o) => o.id)));
  const knownTripIds = useRef<Set<string>>(
    new Set(initialOpenTrips.map((trip) => trip.id)),
  );
  const initialized = useRef(false);
  const refreshInFlightRef = useRef(false);

  const refresh = useCallback(async (silent: boolean) => {
    // Single-flight: a slow request must never be overlapped by the next
    // tick or a manual refresh, so older results cannot overwrite newer.
    if (refreshInFlightRef.current) {
      return;
    }
    refreshInFlightRef.current = true;
    if (!silent) {
      setRefreshing(true);
    }

    try {
      const result = await loadRiderDispatch();
      const nextIds = new Set(result.pool.map((order) => order.id));
      const nextTripIds = new Set(result.openTrips.map((trip) => trip.id));

      if (initialized.current) {
        const newOrders = result.pool.filter(
          (order) => !knownPoolIds.current.has(order.id),
        );
        const newTrips = result.openTrips.filter(
          (trip) => !knownTripIds.current.has(trip.id),
        );
        const newCount = newOrders.length + newTrips.length;
        if (newCount > 0) {
          setPoolAlert((current) => current + newCount);
          playNewOrderSound();
          if (typeof navigator !== "undefined" && "vibrate" in navigator) {
            navigator.vibrate([200, 100, 200]);
          }
        }
      }

      knownPoolIds.current = nextIds;
      knownTripIds.current = nextTripIds;
      initialized.current = true;
      setPool(result.pool);
      setMine(result.mine);
      setOpenTrips(result.openTrips);
      setActiveTrip(result.activeTrip);
      setLastUpdated(new Date());
      if (result.error) {
        setToast({ tone: "error", message: result.error });
      } else {
        setToast((current) =>
          current && current.tone === "error" ? null : current,
        );
      }
    } catch {
      setToast({
        tone: "error",
        message: "Could not refresh deliveries. Check your connection and retry.",
      });
    } finally {
      refreshInFlightRef.current = false;
      setRefreshing(false);
    }
  }, []);

  // Single GPS publisher: RiderLiveGps (mounted below, leader tab only)
  // owns the watch + heartbeat. This handler only surfaces the one case
  // the map cannot fix — a browser with no geolocation at all.
  const pushRiderLocation = useCallback((_orderId: string) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationNotice(
        "This browser cannot share GPS, so live tracking stays off for this delivery. Use Chrome on Android with location allowed.",
      );
      return;
    }
    setLocationNotice(null);
  }, []);

  useEffect(() => {
    initialized.current = true;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }
      void refresh(true);
    }, 10000);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refresh(true);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    // Browsers block audio before a user gesture; prime once on first tap
    // so later new-order sounds can actually play.
    const primeAudio = () => {
      try {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) {
          return;
        }
        const ctx = new Ctor();
        void ctx.resume().finally(() => {
          void ctx.close();
        });
      } catch {
        // Best-effort unlock; vibration + banner still apply.
      }
    };
    document.addEventListener("pointerdown", primeAudio, { once: true });

    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("pointerdown", primeAudio);
    };
  }, [refresh]);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (tab === "pool") {
      setPoolAlert(0);
    }
  }, [tab]);

  const activeCount = mine.active.length;
  // Orders bundled into an open trip are claimable only as that trip, never
  // as singles (migration 025 + the server-side filter in loadRiderDispatch).
  const openTripOrderIds = new Set(
    openTrips.flatMap((trip) => trip.orders.map((order) => order.id)),
  );
  const visiblePoolOrders = pool.filter(
    (order) => !openTripOrderIds.has(order.id),
  );
  // A rider already carrying orders or a trip cannot claim another trip;
  // hide claimable trips until they are free (the RPC filters the same way).
  const hasActiveWork = Boolean(activeTrip) || mine.active.length > 0;
  const claimableTrips = hasActiveWork ? [] : openTrips;
  const poolCount = visiblePoolOrders.length + claimableTrips.length;
  const deliveredTodayCount = mine.delivered_today.length;
  const pendingCash = mine.cash.pending_total;
  const cashLimit = mine.cash.limit || 5000;
  const cashRatio = Math.min(1, Math.max(0, pendingCash / cashLimit));
  const earningsDelta = mine.earnings.today - mine.earnings.yesterday;

  const sortedPool = useMemo(() => {
    const copy = [...visiblePoolOrders];
    switch (sortBy) {
      case "payout":
        copy.sort((a, b) => b.rider_cost - a.rider_cost);
        break;
      case "distance":
        copy.sort((a, b) => a.distance_km - b.distance_km);
        break;
      case "perKm":
        copy.sort((a, b) => (perKm(b) ?? -1) - (perKm(a) ?? -1));
        break;
      default:
        copy.sort(
          (a, b) =>
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
    }
    return copy;
  }, [visiblePoolOrders, sortBy]);

  const onClaimed = (message: string, orderId: string) => {
    setClaimError(null);
    setToast({ tone: "success", message });
    setTab("active");
    router.refresh();
    void refresh(true);
    pushRiderLocation(orderId);

    window.setTimeout(() => {
      activeSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 120);
  };

  const onClaimError = (message: string) => {
    setClaimError(message);
    void refresh(true);
  };

  const onOrderChanged = (message: string) => {
    setToast({ tone: "success", message });
    router.refresh();
    void refresh(true);
  };

  const onTripClaimed = (message: string) => {
    setClaimError(null);
    setToast({ tone: "success", message });
    setTab("active");
    router.refresh();
    void refresh(true);
    pushRiderLocation("");
  };

  const tripOrderIds = new Set(
    (activeTrip?.orders ?? []).map((order) => order.id),
  );
  const visibleActiveOrders = mine.active.filter(
    (order) => !tripOrderIds.has(order.id),
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-600">
            Rider dispatch
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-content sm:text-3xl">
            {riderName ? `Hi, ${riderName}` : "Your deliveries"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Claim orders, follow pickup stops, collect COD, deposit cash.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh(false)}
          disabled={refreshing}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-muted shadow-sm hover:bg-surface-2 disabled:opacity-60"
        >
          <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
          {refreshing ? "Refreshing" : "Refresh"}
        </button>
      </div>

      <div className="mt-4">
        <AvailabilityToggle available={isAvailable} />
      </div>

      {pushPublicKey && (
        <div className="mt-3">
          <PushSubscribeButton publicKey={pushPublicKey} />
        </div>
      )}

      {initialError && (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900" role="alert">
          {initialError}
        </p>
      )}

      {claimError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800 shadow-sm dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{claimError}</p>
          <button
            type="button"
            onClick={() => setClaimError(null)}
            aria-label="Dismiss claim error"
            className="rounded-lg p-1 text-red-700 transition hover:bg-red-100 dark:bg-red-950/40 dark:text-red-200 dark:hover:bg-red-900/50"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {locationNotice && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 shadow-sm dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
          <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{locationNotice}</p>
          <button
            type="button"
            onClick={() => setLocationNotice(null)}
            aria-label="Dismiss location notice"
            className="rounded-lg p-1 text-amber-800 transition hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {toast && (
        <div
          className={`mt-3 rounded-xl border px-3 py-2 text-sm ${
            toast.tone === "error"
              ? "border-red-200 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-900"
          }`}
          role={toast.tone === "error" ? "alert" : "status"}
        >
          {toast.message}
        </div>
      )}

      {poolAlert > 0 && tab !== "pool" && (
        <button
          type="button"
          onClick={() => setTab("pool")}
          className="mt-3 flex w-full items-center gap-2.5 rounded-xl border border-brand-300 bg-brand-50 px-3 py-2.5 text-left text-sm font-semibold text-brand-800 shadow-sm transition hover:bg-brand-100 dark:bg-brand-950/50 dark:text-brand-300 dark:border-brand-900 dark:hover:bg-brand-900/50"
        >
          <BellRing size={16} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {formatNumber(poolAlert)} new trip{poolAlert === 1 ? "" : "s"} /
            deliver{poolAlert === 1 ? "y" : "ies"} in the pool. Tap to view.
          </span>
          <span className="shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-black text-white">
            {formatNumber(poolCount)}
          </span>
        </button>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Pool</p>
          <p className="mt-1 text-2xl font-black tracking-tight text-brand-700">{formatNumber(poolCount)}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Active</p>
          <p className="mt-1 text-2xl font-black tracking-tight text-content">{formatNumber(activeCount)}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Cash in hand</p>
          <p className="mt-1 text-2xl font-black tracking-tight text-amber-700">{formatBdt(pendingCash)}</p>
        </div>
      </div>

      {pendingCash > 0 && cashRatio >= 0.8 && (
        <div
          className={`mt-3 flex flex-wrap items-center gap-2 rounded-2xl border px-3.5 py-3 text-sm shadow-sm ${
            pendingCash >= cashLimit
              ? "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          }`}
          role="alert"
        >
          <ShieldAlert size={16} className="shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">
            {pendingCash >= cashLimit
              ? `Cash limit reached (${formatBdt(pendingCash)} of ${formatBdt(cashLimit)}). Deposit with admin before claiming new orders.`
              : `Cash in hand is near your limit (${formatBdt(pendingCash)} of ${formatBdt(cashLimit)}). Deposit soon so you can keep claiming orders.`}
          </p>
          <Link
            href="/rider/earnings"
            className="inline-flex min-h-9 shrink-0 items-center rounded-xl bg-content px-3 py-1.5 text-xs font-bold text-canvas shadow-sm hover:bg-content/90"
          >
            I deposited — request verification
          </Link>
        </div>
      )}

      <div className="mt-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {([
          { key: "pool" as const, label: `New Pool · ${poolCount}` },
          { key: "active" as const, label: `My Active · ${activeCount}` },
          { key: "cash" as const, label: `Delivered & Cash · ${deliveredTodayCount}` },
        ]).map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? "border-content bg-content text-canvas"
                  : "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700 dark:border-brand-900"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-[11px] text-muted">
        Auto-refreshes every 10 seconds{lastUpdated ? ` · Updated ${lastUpdated.toLocaleTimeString()}` : ""}.
      </p>

      <div className="mt-3">
        <RiderLiveGps orders={mine.active} compact activeTrip={activeTrip} />
      </div>

      {tab !== "cash" && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] leading-relaxed text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-900">
          <Banknote size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            <strong>You earn</strong> the payout shown on each order.{" "}
            <strong>Collect COD</strong> is cash you collect for the customer and
            return to admin — it is not your payout.
          </span>
        </p>
      )}

      {tab === "pool" && (
        <section className="mt-4 space-y-3">
          {isAvailable && claimableTrips.length > 0 && (
            <>
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                Grouped trips · one run, one stop list
              </p>
              {claimableTrips.map((trip) => (
                <OpenTripCard
                  key={trip.id}
                  trip={trip}
                  onClaimed={onTripClaimed}
                  onError={onClaimError}
                />
              ))}
            </>
          )}
          {isAvailable && visiblePoolOrders.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-muted">
                Sort pool
              </span>
              {([
                { key: "waiting" as const, label: "Longest waiting" },
                { key: "payout" as const, label: "Best payout" },
                { key: "distance" as const, label: "Nearest" },
                { key: "perKm" as const, label: "Best ৳/km" },
              ]).map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setSortBy(option.key)}
                  aria-pressed={sortBy === option.key}
                  className={`rounded-full border px-2.5 py-1.5 text-[11px] font-bold transition ${
                    sortBy === option.key
                      ? "border-content bg-content text-canvas"
                      : "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700 dark:border-brand-900"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
          {!isAvailable ? (
            <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
              <Bike size={30} className="mx-auto text-subtle" aria-hidden="true" />
              <p className="mt-3 text-base font-bold text-content">You are off duty</p>
              <p className="mt-1 text-sm text-muted">
                Turn on availability above to see and claim new pool orders.
                Your active deliveries are unaffected.
              </p>
            </div>
          ) : visiblePoolOrders.length === 0 && claimableTrips.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
              <Bike size={30} className="mx-auto text-subtle" aria-hidden="true" />
              <p className="mt-3 text-base font-bold text-content">No orders in the pool</p>
              <p className="mt-1 text-sm text-muted">
                New confirmed orders appear here automatically every 10 seconds.
                Keep this tab open while you are available.
              </p>
            </div>
          ) : visiblePoolOrders.length === 0 ? null : (
            sortedPool.map((order) => (
              <PoolCard
                key={order.id}
                order={order}
                onClaimed={onClaimed}
                onError={onClaimError}
              />
            ))
          )}
        </section>
      )}

      {tab === "active" && (
        <section ref={activeSectionRef} className="mt-4 scroll-mt-16 space-y-3">
          {activeTrip && (
            <RiderTripView
              trip={activeTrip}
              onChanged={onOrderChanged}
              onError={(message) =>
                setToast({ tone: "error", message })
              }
            />
          )}
          {visibleActiveOrders.length === 0 && !activeTrip ? (
            <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
              <Truck size={30} className="mx-auto text-subtle" aria-hidden="true" />
              <p className="mt-3 text-base font-bold text-content">No active deliveries</p>
              <p className="mt-1 text-sm text-muted">
                Accept an order from New Pool. When admin marks it ready, confirm
                pickup here.
              </p>
            </div>
          ) : (
            visibleActiveOrders.map((order) => (
              <ActiveOrderCard
                key={order.id}
                order={order}
                onChanged={onOrderChanged}
              />
            ))
          )}
        </section>
      )}

      {tab === "cash" && (
        <section className="mt-4 space-y-3">
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Delivery earnings</p>
                <p className="mt-1 text-3xl font-black tracking-tight text-emerald-700">{formatBdt(mine.earnings.today)}</p>
                <p className="mt-1 text-xs text-muted">
                  Today · {formatNumber(mine.earnings.deliveries_today)} deliver{mine.earnings.deliveries_today === 1 ? "y" : "ies"}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Yesterday {formatBdt(mine.earnings.yesterday)} ·{" "}
                  {earningsDelta > 0
                    ? `+${formatBdt(earningsDelta)} vs yesterday`
                    : earningsDelta < 0
                      ? `−${formatBdt(Math.abs(earningsDelta))} vs yesterday`
                      : "same as yesterday"}
                </p>
              </div>
              <div className="shrink-0 rounded-xl bg-emerald-50 px-3 py-2 text-right text-xs font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-emerald-600">This week</span>
                {formatBdt(mine.earnings.week)}
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs">
              <div className="rounded-xl bg-surface-2 px-2.5 py-2">
                <dt className="font-semibold text-muted">This week</dt>
                <dd className="mt-0.5 font-black text-content">{formatBdt(mine.earnings.week)}</dd>
                <dd className="text-[11px] text-muted">{formatNumber(mine.earnings.deliveries_week)} deliveries</dd>
              </div>
              <div className="rounded-xl bg-surface-2 px-2.5 py-2">
                <dt className="font-semibold text-muted">This month</dt>
                <dd className="mt-0.5 font-black text-content">{formatBdt(mine.earnings.month)}</dd>
                <dd className="text-[11px] text-muted">{formatNumber(mine.earnings.deliveries_month)} deliveries</dd>
              </div>
            </dl>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Based on the rider pay saved on each delivered order. Cash in hand is separate and must be deposited.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Cash in hand (undeposited)</p>
                <p className="mt-1 text-3xl font-black tracking-tight text-amber-700">{formatBdt(pendingCash)}</p>
                <p className="mt-1 text-xs text-muted">{formatNumber(mine.cash.pending_count)} pending deposit(s) · limit {formatBdt(cashLimit)}</p>
              </div>
              <div className={`rounded-xl px-3 py-2 text-xs font-bold ${pendingCash >= cashLimit ? "bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900" : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900"}`}>
                {pendingCash >= cashLimit ? "Limit reached" : "Within limit"}
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
              <div className={`h-full rounded-full ${pendingCash >= cashLimit ? "bg-red-500" : "bg-amber-500"}`} style={{ width: `${cashRatio * 100}%` }} />
            </div>
            {pendingCash >= cashLimit && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-red-700">
                <ShieldAlert size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                Deposit cash with admin before claiming new orders.
              </p>
            )}
            {pendingCash > 0 && (
              <Link
                href="/rider/earnings"
                className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-3 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700"
              >
                <Banknote size={15} aria-hidden="true" />
                I deposited cash — request verification
              </Link>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Delivered today</h2>
            {mine.delivered_today.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No deliveries completed today yet. Your payout appears here after
                your first completed order.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {mine.delivered_today.map((order) => (
                  <li key={order.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-content">{order.order_number}</p>
                      <p className="truncate text-xs text-muted">{order.customer_name} · {order.zone_name}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-black text-emerald-700">+{formatBdt(order.rider_cost)}</p>
                      <p className="text-[11px] font-semibold text-muted">
                        COD {formatBdt(order.total_payable)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
            <p className="flex items-center gap-1.5 font-bold">
              <Banknote size={14} aria-hidden="true" />
              COD rule
            </p>
            <p className="mt-1">Collect exact cash on delivery. Keep cash under ৳5,000. Deposit with admin from the COD desk.</p>
          </div>
        </section>
      )}
    </div>
  );
}
