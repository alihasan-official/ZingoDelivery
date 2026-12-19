"use client";

import {
  ArrowRight,
  Banknote,
  BellRing,
  Bike,
  Clock3,
  MapPin,
  Navigation,
  Package,
  Phone,
  RefreshCw,
  ShieldAlert,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";

import { claimOrder, claimTrip, loadRiderDispatch } from "@/app/rider/actions";
import AvailabilityToggle from "@/components/rider/AvailabilityToggle";
import NewRequestSheet from "@/components/rider/NewRequestSheet";
import RiderLiveGps from "@/components/rider/RiderLiveGps";
import RiderTripView from "@/components/rider/RiderTrip";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { estimateMinutesForKm } from "@/lib/delivery/geo";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import { submitPlatformFee } from "@/app/rider/actions";
import type {
  RiderActiveOrder,
  RiderMyOrdersPayload,
  RiderOpenTrip,
  RiderPoolOrder,
  RiderTrip as RiderTripPayload,
} from "@/types/database";

type Toast = {
  tone: "error" | "success" | "info";
  message: string;
};

type PoolSort = "waiting" | "payout" | "distance" | "perKm";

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
      return "Confirm pickup when you have the order";
    case "out_for_delivery":
      return "Collect cash and complete delivery";
    default:
      return "Waiting for the order to be ready";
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

function StatCard({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "brand" | "amber";
}) {
  const valueTone =
    tone === "brand"
      ? "text-emerald-700 dark:text-emerald-300"
      : tone === "amber"
        ? "text-amber-700 dark:text-amber-300"
        : "text-content";

  return (
    <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className={`mt-1 text-lg font-black tracking-tight ${valueTone}`}>
        {value}
      </p>
      {hint && <p className="text-[10px] leading-tight text-subtle">{hint}</p>}
    </div>
  );
}

function SectionHeading({
  title,
  count,
  hint,
}: {
  title: string;
  count?: number;
  hint?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-lg font-black tracking-tight text-content">
          {title}
          {typeof count === "number" && (
            <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-black text-muted ring-1 ring-inset ring-line">
              {formatNumber(count)}
            </span>
          )}
        </h2>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
    </div>
  );
}

function ProgressSteps({ status }: { status: RiderActiveOrder["status"] }) {
  const steps = [
    { label: "Assigned", done: true },
    {
      label: "Picked up",
      done: status === "out_for_delivery" || status === "delivered",
    },
    { label: "Delivered", done: status === "delivered" },
  ];

  return (
    <ol className="mt-3 flex items-center gap-1.5" aria-label="Delivery progress">
      {steps.map((step, index) => (
        <li key={step.label} className="flex flex-1 items-center gap-1.5">
          <span
            className={`flex shrink-0 items-center gap-1 text-[10px] font-bold ${
              step.done ? "text-emerald-700 dark:text-emerald-300" : "text-subtle"
            }`}
          >
            <span
              className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] text-white ${
                step.done ? "bg-emerald-600" : "bg-line text-subtle"
              }`}
              aria-hidden="true"
            >
              {index + 1}
            </span>
            {step.label}
          </span>
          {index < steps.length - 1 && (
            <span
              className={`h-0.5 flex-1 rounded-full ${
                steps[index + 1]?.done ? "bg-emerald-500" : "bg-line"
              }`}
              aria-hidden="true"
            />
          )}
        </li>
      ))}
    </ol>
  );
}

function AcceptButton({
  orderId,
  onClaimed,
  onError,
  compact = false,
}: {
  orderId: string;
  onClaimed: (message: string, orderId: string) => void;
  onError: (message: string) => void;
  compact?: boolean;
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

            onClaimed(result.success ?? "Order accepted.", orderId);
          } catch {
            onError(
              "Could not reach the server while accepting. Check your connection and try again.",
            );
          }
        });
      }}
      className={
        compact
          ? "inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-700 px-3 py-2 text-xs font-black text-white shadow-sm transition hover:bg-brand-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          : "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 py-3 text-sm font-black text-white shadow-glow transition hover:bg-brand-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
      }
    >
      <Bike size={compact ? 15 : 18} aria-hidden="true" />
      {pending ? "Accepting…" : "Accept"}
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
            onClaimed(result.success ?? "Trip accepted.");
          } catch {
            onError(
              "Could not reach the server while accepting the trip. Check your connection and try again.",
            );
          }
        });
      }}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-700 px-4 py-3 text-sm font-black text-white shadow-glow transition hover:bg-brand-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Bike size={18} aria-hidden="true" />
      {pending ? "Accepting trip…" : "Accept trip"}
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
    <article className="overflow-hidden rounded-3xl border border-brand-300 bg-surface shadow-soft dark:border-brand-900">
      <div className="bg-gradient-to-br from-brand-800 to-brand-700 px-4 py-3 text-white">
        <p className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-brand-200">
          <Truck size={12} aria-hidden="true" />
          Grouped trip
        </p>
        <p className="mt-0.5 text-sm font-black tracking-tight">
          {trip.orders.map((order) => order.order_number).join(" + ")}
        </p>
        <p className="mt-0.5 text-[11px] text-brand-100">
          {trip.zone_name} · {formatNumber(trip.order_count)} orders ·{" "}
          {formatNumber(trip.stop_count)} stops
        </p>
      </div>

      <div className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1">
            <Clock3 size={12} aria-hidden="true" />
            {ageLabel(trip.created_at)}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin size={12} aria-hidden="true" />
            {formatNumber(trip.estimated_distance_km)} km
            {trip.estimated_duration_min !== null &&
              ` · ~${formatNumber(trip.estimated_duration_min)} min`}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-emerald-50 px-3 py-2 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:ring-emerald-900">
            <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
              Trip payout
            </p>
            <p className="text-lg font-black text-emerald-900 dark:text-emerald-300">
              {trip.total_payout > 0 ? formatBdt(trip.total_payout) : "Pending"}
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50 px-3 py-2 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900">
            <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700">
              Collect COD
            </p>
            <p className="text-lg font-black text-amber-900 dark:text-amber-200">
              {formatBdt(trip.total_cod)}
            </p>
          </div>
        </div>

        <ul className="mt-3 space-y-1.5">
          {trip.orders.map((order) => (
            <li
              key={order.id}
              className="flex items-start gap-2 rounded-xl bg-surface-2 px-2.5 py-2 text-[11px]"
            >
              <MapPin
                size={12}
                className="mt-0.5 shrink-0 text-brand-600"
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="font-bold text-content">
                  {order.order_number}
                </span>{" "}
                · {order.customer_name}
                <span className="block truncate text-muted">
                  {order.delivery_address}
                </span>
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-3">
          <TripClaimButton tripId={trip.id} onClaimed={onClaimed} onError={onError} />
        </div>
      </div>
    </article>
  );
}

function PoolCard({
  order,
  onOpen,
  onClaimed,
  onError,
}: {
  order: RiderPoolOrder;
  onOpen: () => void;
  onClaimed: (message: string, orderId: string) => void;
  onError: (message: string) => void;
}) {
  const mins = minutesAgo(order.created_at);
  const urgent = mins >= 10;
  const perKmValue = perKmText(order);
  const firstStop = order.pickup_stops[0] ?? null;
  const etaMinutes = estimateMinutesForKm(order.distance_km);

  return (
    <article className="rounded-3xl border border-line bg-surface p-4 shadow-soft">
      <button
        type="button"
        onClick={onOpen}
        className="w-full text-left"
        aria-label={`View request ${order.order_number}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-black tracking-tight text-content">
                {order.order_number}
              </span>
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
                {order.zone_name}
              </span>
              {urgent && (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900">
                  Waiting {ageLabel(order.created_at)}
                </span>
              )}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1">
                <Clock3 size={11} aria-hidden="true" />
                {ageLabel(order.created_at)}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin size={11} aria-hidden="true" />
                {formatNumber(order.distance_km)} km
              </span>
              <span className="inline-flex items-center gap-1">
                <Navigation size={11} aria-hidden="true" />
                ~{formatNumber(etaMinutes)} min
              </span>
              <span>{formatNumber(order.item_count)} item(s)</span>
            </p>
          </div>

          <div className="shrink-0 rounded-2xl bg-emerald-50 px-3 py-2 text-right ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:ring-emerald-900">
            <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
              You earn
            </p>
            <p className="text-base font-black text-emerald-900 dark:text-emerald-300">
              {payoutText(order.rider_cost)}
            </p>
            {perKmValue && (
              <p className="text-[10px] font-bold text-emerald-700">{perKmValue}</p>
            )}
          </div>
        </div>

        <div className="mt-3 space-y-1.5 rounded-2xl bg-surface-2 px-3 py-2.5 text-[11px]">
          <p className="flex items-start gap-1.5 text-muted">
            <Package
              size={12}
              className="mt-0.5 shrink-0 text-brand-600"
              aria-hidden="true"
            />
            <span className="min-w-0 truncate">
              <span className="font-bold text-content">
                {formatNumber(order.pickup_stops.length)} pickup
              </span>
              {firstStop && ` · ${firstStop.label}`}
            </span>
          </p>
          <p className="flex items-start gap-1.5 text-muted">
            <MapPin
              size={12}
              className="mt-0.5 shrink-0 text-red-500"
              aria-hidden="true"
            />
            <span className="min-w-0 truncate">
              <span className="font-bold text-content">{order.customer_name}</span>
              {` · ${order.delivery_address}`}
            </span>
          </p>
        </div>
      </button>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-black text-content transition hover:bg-surface-2"
        >
          Details
        </button>
        <AcceptButton
          orderId={order.id}
          onClaimed={onClaimed}
          onError={onError}
          compact
        />
      </div>
    </article>
  );
}

function ActiveDeliveryCard({ order }: { order: RiderActiveOrder }) {
  return (
    <article className="rounded-3xl border border-line bg-surface p-4 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-brand-600">
            Active delivery
          </p>
          <p className="mt-0.5 text-base font-black tracking-tight text-content">
            {order.order_number}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {order.zone_name} · {formatNumber(order.distance_km)} km ·{" "}
            {ageLabel(order.created_at)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <OrderStatusPill status={order.status} />
          <p className="mt-1 text-lg font-black text-emerald-700 dark:text-emerald-300">
            {payoutText(order.rider_cost)}
          </p>
          <p className="text-[10px] text-muted">COD {formatBdt(order.total_payable)}</p>
        </div>
      </div>

      <ProgressSteps status={order.status} />

      <p className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-brand-700 dark:text-brand-300">
        <Navigation size={12} aria-hidden="true" />
        Next: {nextActionFor(order)}
      </p>

      <div className="mt-3 rounded-2xl bg-surface-2 px-3 py-2.5">
        <p className="text-sm font-bold text-content">{order.customer_name}</p>
        <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">
          {order.delivery_address}
        </p>
        {order.delivery_note && (
          <p className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Note: {order.delivery_note}
          </p>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <Link
          href={`/rider/orders/${order.id}`}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-700 px-3 py-2 text-xs font-black text-white shadow-sm transition hover:bg-brand-800"
        >
          Continue delivery
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
        <a
          href={`tel:${order.customer_phone}`}
          aria-label={`Call ${order.customer_name}`}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-content transition hover:bg-surface-2"
        >
          <Phone size={16} aria-hidden="true" />
        </a>
        <a
          href={mapHref(order.delivery_lat, order.delivery_lng, order.delivery_address)}
          target="_blank"
          rel="noreferrer"
          aria-label="Open drop-off in maps"
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-content transition hover:bg-surface-2"
        >
          <Navigation size={16} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}

export default function RiderDispatch({
  initialPool,
  initialMine,
  initialOpenTrips = [],
  initialActiveTrip = null,
  initialTab = "pool",
  riderName,
  initialError,
  isAvailable = true,
}: {
  initialPool: RiderPoolOrder[];
  initialMine: RiderMyOrdersPayload;
  initialOpenTrips?: RiderOpenTrip[];
  initialActiveTrip?: RiderTripPayload | null;
  initialTab?: "pool" | "active";
  riderName: string | null;
  initialError: string | null;
  isAvailable?: boolean;
}) {
  const router = useRouter();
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
  const [feeBusy, setFeeBusy] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [poolAlert, setPoolAlert] = useState(0);
  const [sortBy, setSortBy] = useState<PoolSort>("waiting");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const knownPoolIds = useRef<Set<string>>(new Set(initialPool.map((o) => o.id)));
  const knownTripIds = useRef<Set<string>>(
    new Set(initialOpenTrips.map((trip) => trip.id)),
  );
  const initialized = useRef(false);
  const refreshInFlightRef = useRef(false);
  const hasActiveWorkRef = useRef(
    Boolean(initialActiveTrip) || initialMine.active.length > 0,
  );
  const selectedRef = useRef<string | null>(null);

  selectedRef.current = selectedOrderId;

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

      const newOrders = initialized.current
        ? result.pool.filter((order) => !knownPoolIds.current.has(order.id))
        : [];
      const newTrips = initialized.current
        ? result.openTrips.filter((trip) => !knownTripIds.current.has(trip.id))
        : [];
      const newCount = newOrders.length + newTrips.length;

      if (newCount > 0) {
        setPoolAlert((current) => current + newCount);
        playNewOrderSound();
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate([200, 100, 200]);
        }
      }

      knownPoolIds.current = nextIds;
      knownTripIds.current = nextTripIds;
      initialized.current = true;
      hasActiveWorkRef.current =
        Boolean(result.activeTrip) || result.mine.active.length > 0;

      setPool(result.pool);
      setMine(result.mine);
      setOpenTrips(result.openTrips);
      setActiveTrip(result.activeTrip);
      setLastUpdated(new Date());

      // Present a genuinely new request immediately when the rider is free.
      if (
        newOrders.length > 0 &&
        !hasActiveWorkRef.current &&
        !selectedRef.current &&
        typeof document !== "undefined" &&
        document.visibilityState === "visible"
      ) {
        const newest = newOrders[newOrders.length - 1];
        if (newest) {
          setSelectedOrderId(newest.id);
        }
      }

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

  async function handleSubmitPlatformFee() {
    if (feeBusy) {
      return;
    }
    setFeeBusy(true);
    const result = await submitPlatformFee();
    setFeeBusy(false);
    if (result.error) {
      setToast({ tone: "error", message: result.error });
      return;
    }
    setToast({
      tone: "success",
      message: `Platform fee ${formatBdt(result.amount ?? 0)} submitted.`,
    });
  }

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

    const id = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (initialTab !== "active") {
      return;
    }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      document.getElementById("active")?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "start",
      });
    }, 160);

    return () => window.clearTimeout(timer);
  }, [initialTab]);

  const activeCount = mine.active.length;
  const openTripOrderIds = new Set(
    openTrips.flatMap((trip) => trip.orders.map((order) => order.id)),
  );
  const visiblePoolOrders = pool.filter(
    (order) => !openTripOrderIds.has(order.id),
  );
  const hasActiveWork = Boolean(activeTrip) || mine.active.length > 0;
  const claimableTrips = hasActiveWork ? [] : openTrips;
  const poolCount = visiblePoolOrders.length + claimableTrips.length;
  const deliveredTodayCount = mine.delivered_today.length;
  const pendingCash = mine.cash.pending_total;
  const cashLimit = mine.cash.limit || 5000;
  const cashRatio = Math.min(1, Math.max(0, pendingCash / cashLimit));
  const earningsDelta = mine.earnings.today - mine.earnings.yesterday;

  const selectedOrder = selectedOrderId
    ? pool.find((order) => order.id === selectedOrderId) ?? null
    : null;

  useEffect(() => {
    if (selectedOrderId && !selectedOrder) {
      setSelectedOrderId(null);
    }
  }, [selectedOrderId, selectedOrder]);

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
    setSelectedOrderId(null);
    setToast({ tone: "success", message });
    router.refresh();
    void refresh(true);
    pushRiderLocation(orderId);
    window.setTimeout(() => router.push(`/rider/orders/${orderId}`), 180);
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
    router.refresh();
    void refresh(true);
    pushRiderLocation("");

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => {
      document.getElementById("active")?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "start",
      });
    }, 180);
  };

  const tripOrderIds = new Set(
    (activeTrip?.orders ?? []).map((order) => order.id),
  );
  const visibleActiveOrders = mine.active.filter(
    (order) => !tripOrderIds.has(order.id),
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-600">
            Rider dashboard
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-content sm:text-3xl">
            {riderName ? `Hi, ${riderName}` : "Ready to ride?"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isAvailable
              ? "You’re on duty. New requests arrive below."
              : "Go online to receive new delivery requests."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh(false)}
          disabled={refreshing}
          aria-label="Refresh deliveries"
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-muted shadow-sm transition hover:bg-surface-2 disabled:opacity-60"
        >
          <RefreshCw
            size={14}
            className={refreshing ? "animate-spin" : ""}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">
            {refreshing ? "Refreshing" : "Refresh"}
          </span>
        </button>
      </div>

      <div className="mt-4">
        <AvailabilityToggle available={isAvailable} />
      </div>

      {initialError && (
        <p
          className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          role="alert"
        >
          {initialError}
        </p>
      )}

      {claimError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800 shadow-sm dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{claimError}</p>
          <button
            type="button"
            onClick={() => setClaimError(null)}
            aria-label="Dismiss error"
            className="rounded-lg p-1 text-red-700 transition hover:bg-red-100 dark:text-red-200 dark:hover:bg-red-900/50"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {locationNotice && (
        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 shadow-sm dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{locationNotice}</p>
          <button
            type="button"
            onClick={() => setLocationNotice(null)}
            aria-label="Dismiss location notice"
            className="rounded-lg p-1 text-amber-800 transition hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/50"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {toast && (
        <div
          className={`mt-3 rounded-2xl border px-3 py-2.5 text-sm ${
            toast.tone === "error"
              ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              : toast.tone === "info"
                ? "border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-200"
                : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
          }`}
          role={toast.tone === "error" ? "alert" : "status"}
        >
          {toast.message}
        </div>
      )}

      {poolAlert > 0 && (
        <a
          href="#pool"
          className="mt-3 flex w-full items-center gap-2.5 rounded-2xl border border-brand-300 bg-brand-50 px-3 py-2.5 text-sm font-semibold text-brand-800 shadow-sm transition hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950/50 dark:text-brand-200"
        >
          <BellRing size={16} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {formatNumber(poolAlert)} new request
            {poolAlert === 1 ? "" : "s"} in the pool. Tap to view.
          </span>
          <ArrowRight size={15} className="shrink-0" aria-hidden="true" />
        </a>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2">
        <StatCard
          label="Today"
          value={formatBdt(mine.earnings.today)}
          hint={
            earningsDelta > 0
              ? `+${formatBdt(earningsDelta)} vs yesterday`
              : earningsDelta < 0
                ? `−${formatBdt(Math.abs(earningsDelta))} vs yesterday`
                : "Same as yesterday"
          }
          tone="brand"
        />
        <StatCard
          label="Deliveries"
          value={formatNumber(mine.earnings.deliveries_today)}
          hint={`Platform fee: ${formatBdt(mine.earnings.deliveries_today * 5)}`}
        />
        <StatCard
          label="Active"
          value={formatNumber(activeCount)}
          hint={activeCount === 1 ? "Delivery in hand" : "Deliveries in hand"}
        />
      </div>

      <button
        type="button"
        disabled={feeBusy}
        onClick={() => void handleSubmitPlatformFee()}
        className="mt-3 w-full rounded-2xl border border-brand-200 bg-white px-4 py-3 text-sm font-bold text-brand-800 transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-brand-200"
      >
        {feeBusy
          ? "Submitting platform fee…"
          : `Submit platform fee (${formatBdt(mine.earnings.deliveries_today * 5)})`}
      </button>

      <Link
        href="/rider/earnings#deposit"
        className="mt-3 block overflow-hidden rounded-3xl bg-gradient-to-br from-brand-900 via-brand-800 to-emerald-700 p-4 text-white shadow-glow"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-brand-200">
              <Banknote size={12} aria-hidden="true" />
              Cash in hand
            </p>
            <p className="mt-1 text-2xl font-black tracking-tight">
              {formatBdt(pendingCash)}
            </p>
            <p className="mt-0.5 text-[11px] text-brand-100">
              {pendingCash >= cashLimit
                ? "Limit reached — deposit before accepting more."
                : pendingCash > 0
                  ? `Limit ${formatBdt(cashLimit)} · deposit with admin`
                  : "All settled — nothing to deposit."}
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-inset ring-white/20">
            <Wallet size={19} aria-hidden="true" />
          </span>
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/20">
          <div
            className={`h-full rounded-full ${
              pendingCash >= cashLimit ? "bg-red-400" : "bg-amber-300"
            }`}
            style={{ width: `${Math.max(cashRatio * 100, pendingCash > 0 ? 4 : 0)}%` }}
          />
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-brand-100">
            {formatNumber(deliveredTodayCount)} delivered today
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-black">
            {pendingCash > 0 ? "Deposit cash" : "View earnings"}
            <ArrowRight size={12} aria-hidden="true" />
          </span>
        </div>
      </Link>

      <div className="mt-3 grid grid-cols-4 gap-2">
        <a
          href="#pool"
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface px-1 py-3 text-center shadow-sm transition hover:border-brand-300 hover:bg-surface-2"
        >
          <span className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
            <Bike size={19} aria-hidden="true" />
            {poolCount > 0 && (
              <span className="absolute -right-1 -top-1 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-brand-700 px-1 text-[9px] font-black text-white">
                {formatNumber(poolCount)}
              </span>
            )}
          </span>
          <span className="text-[10px] font-bold text-content">Requests</span>
        </a>
        <a
          href="#active"
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface px-1 py-3 text-center shadow-sm transition hover:border-brand-300 hover:bg-surface-2"
        >
          <span className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
            <Truck size={19} aria-hidden="true" />
            {activeCount > 0 && (
              <span className="absolute -right-1 -top-1 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 text-[9px] font-black text-white">
                {formatNumber(activeCount)}
              </span>
            )}
          </span>
          <span className="text-[10px] font-bold text-content">Active</span>
        </a>
        <Link
          href="/rider/earnings"
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface px-1 py-3 text-center shadow-sm transition hover:border-brand-300 hover:bg-surface-2"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            <Wallet size={19} aria-hidden="true" />
          </span>
          <span className="text-[10px] font-bold text-content">Earnings</span>
        </Link>
        <Link
          href="/support"
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface px-1 py-3 text-center shadow-sm transition hover:border-brand-300 hover:bg-surface-2"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-surface-2 text-muted">
            <ShieldAlert size={19} aria-hidden="true" />
          </span>
          <span className="text-[10px] font-bold text-content">Support</span>
        </Link>
      </div>

      {(mine.active.length > 0 || activeTrip) && (
        <div className="mt-4">
          <RiderLiveGps orders={mine.active} compact activeTrip={activeTrip} />
        </div>
      )}

      <section id="active" className="mt-6 scroll-mt-24 space-y-3">
        <SectionHeading
          title="Active delivery"
          count={activeCount + (activeTrip ? 1 : 0)}
          hint="Pickup, navigate and collect COD from the delivery screen."
        />

        {activeTrip && (
          <RiderTripView
            trip={activeTrip}
            onChanged={onOrderChanged}
            onError={(message) => setToast({ tone: "error", message })}
          />
        )}

        {visibleActiveOrders.map((order) => (
          <ActiveDeliveryCard key={order.id} order={order} />
        ))}

        {visibleActiveOrders.length === 0 && !activeTrip && (
          <div className="rounded-3xl border border-dashed border-line bg-surface px-5 py-8 text-center">
            <Truck size={28} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-content">
              No active deliveries
            </p>
            <p className="mt-1 text-xs text-muted">
              Accept a request from the pool and it will appear here with its
              pickup checklist.
            </p>
          </div>
        )}
      </section>

      <section id="pool" className="mt-6 scroll-mt-24 space-y-3">
        <SectionHeading
          title="New requests"
          count={poolCount}
          hint="Auto-refreshes every 10 seconds"
        />

        {!isAvailable ? (
          <div className="rounded-3xl border border-dashed border-line bg-surface px-5 py-8 text-center">
            <Bike size={28} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-content">You’re off duty</p>
            <p className="mt-1 text-xs text-muted">
              Turn on availability above to see and accept new requests. Active
              deliveries are unaffected.
            </p>
          </div>
        ) : poolCount === 0 ? (
          <div className="rounded-3xl border border-dashed border-line bg-surface px-5 py-8 text-center">
            <BellRing size={28} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-content">
              No requests right now
            </p>
            <p className="mt-1 text-xs text-muted">
              Keep this tab open while you’re online. New confirmed orders appear
              here automatically.
            </p>
          </div>
        ) : (
          <>
            {claimableTrips.length > 0 && (
              <>
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-muted">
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

            {visiblePoolOrders.length > 1 && (
              <div className="hide-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {(
                  [
                    { key: "waiting" as const, label: "Longest waiting" },
                    { key: "payout" as const, label: "Best payout" },
                    { key: "distance" as const, label: "Nearest" },
                    { key: "perKm" as const, label: "Best ৳/km" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setSortBy(option.key)}
                    aria-pressed={sortBy === option.key}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                      sortBy === option.key
                        ? "border-brand-700 bg-brand-700 text-white"
                        : "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}

            {sortedPool.map((order) => (
              <PoolCard
                key={order.id}
                order={order}
                onOpen={() => setSelectedOrderId(order.id)}
                onClaimed={onClaimed}
                onError={onClaimError}
              />
            ))}
          </>
        )}

        <p className="pt-1 text-center text-[11px] text-subtle">
          {lastUpdated
            ? `Updated ${lastUpdated.toLocaleTimeString()} · `
            : ""}
          You earn the payout shown; COD is collected for the customer and
          deposited with admin.
        </p>
      </section>

      {selectedOrder && (
        <NewRequestSheet
          key={selectedOrder.id}
          order={selectedOrder}
          onClaimed={onClaimed}
          onClose={() => setSelectedOrderId(null)}
          onExpired={() => {
            setSelectedOrderId(null);
            setToast({
              tone: "info",
              message:
                "That request timed out on your screen. It stays available in the pool.",
            });
          }}
        />
      )}
    </main>
  );
}
