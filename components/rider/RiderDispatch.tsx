"use client";

import {
  Banknote,
  Bike,
  CheckCircle2,
  Clock3,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  ShieldAlert,
  Store,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { claimOrder, loadRiderDispatch } from "@/app/rider/actions";
import type { MapPoint, RiderRouteStop } from "@/components/map/mapConfig";
import RiderLiveGps, { type RiderFix } from "@/components/rider/RiderLiveGps";
import { DeliveryForm, PickupForm } from "@/components/rider/RiderOrderActions";
import RiderRouteMap from "@/components/rider/RiderRouteMap";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { createClient } from "@/lib/supabase/client";
import { pushRiderLocation as pushRiderLocationRpc } from "@/lib/supabase/rider-location";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type {
  RiderActiveOrder,
  RiderMyOrdersPayload,
  RiderPickupStop,
  RiderPoolOrder,
} from "@/types/database";

/** Chittagong fallback used until the zone hub coordinates arrive. */
const HUB_FALLBACK: MapPoint = { lat: 22.3591, lng: 91.8215 };
const MAX_ACTIVE_ORDERS = 2;
const POOL_REFRESH_MS = 8000;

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

function hasCoords(lat: number | null, lng: number | null): boolean {
  return (
    lat !== null &&
    lng !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  );
}

function pointFrom(lat: number | null, lng: number | null): MapPoint | null {
  if (
    lat === null ||
    lng === null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null;
  }

  return { lat, lng };
}

function directionsHref(
  lat: number | null,
  lng: number | null,
  fallback: string,
): string {
  if (hasCoords(lat, lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
  }

  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    fallback,
  )}&travelmode=driving`;
}

function hubPoint(order: RiderActiveOrder | null): MapPoint {
  if (order) {
    const point = pointFrom(order.hub_lat, order.hub_lng);

    if (point) {
      return point;
    }
  }

  return HUB_FALLBACK;
}

function routeStops(order: RiderActiveOrder | null): RiderRouteStop[] {
  if (!order) {
    return [];
  }

  const points: RiderRouteStop[] = [];

  for (const stop of order.pickup_stops) {
    const point = pointFrom(stop.lat, stop.lng);

    if (point) {
      points.push({ ...point, label: stop.label, kind: stop.kind });
    }
  }

  return points;
}

function StopCard({
  stop,
  index,
}: {
  stop: RiderPickupStop;
  index: number;
}) {
  const hub = stop.kind === "hub";
  const navigate = directionsHref(
    stop.lat,
    stop.lng,
    [stop.label, stop.area].filter(Boolean).join(", "),
  );

  return (
    <div
      className={`rounded-xl border px-3 py-2.5 ${
        hub ? "border-brand-200 bg-brand-50" : "border-amber-200 bg-amber-50"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            {hub ? (
              <Store size={13} className="text-brand-700" aria-hidden="true" />
            ) : (
              <Truck size={13} className="text-amber-700" aria-hidden="true" />
            )}
            Pickup {index + 1} · {hub ? "Zingo hub" : "Partner dokan"}
          </p>
          <p className="mt-1 text-sm font-bold text-slate-900">{stop.label}</p>
          {stop.area && <p className="text-xs text-slate-600">{stop.area}</p>}
        </div>

        <div className="flex shrink-0 flex-col gap-1.5">
          {!hub && stop.phone && (
            <a
              href={`tel:${stop.phone}`}
              className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-amber-800 ring-1 ring-inset ring-amber-300 hover:bg-amber-100"
            >
              <Phone size={13} aria-hidden="true" />
              Call dokan
            </a>
          )}
          <a
            href={navigate}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
          >
            <Navigation size={13} aria-hidden="true" />
            Navigate
          </a>
        </div>
      </div>

      {stop.items.length > 0 && (
        <ul className="mt-2 space-y-1">
          {stop.items.map((item, itemIndex) => (
            <li
              key={`${item.name}-${itemIndex}`}
              className="flex items-center justify-between gap-2 text-xs text-slate-700"
            >
              <span className="min-w-0 truncate">
                <strong className="font-semibold">
                  {formatNumber(item.quantity)} ×
                </strong>{" "}
                {item.name}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ClaimButton({
  claiming,
  onClaim,
}: {
  claiming: boolean;
  onClaim: () => void;
}) {
  return (
    <button
      type="button"
      disabled={claiming}
      onClick={onClaim}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Bike size={18} aria-hidden="true" />
      {claiming ? "Claiming…" : "Claim Order"}
    </button>
  );
}

function PoolCard({
  order,
  claiming,
  onClaim,
}: {
  order: RiderPoolOrder;
  claiming: boolean;
  onClaim: (orderId: string) => void;
}) {
  const age = ageLabel(order.created_at);
  const mins = minutesAgo(order.created_at);
  const urgent = mins >= 10;
  const stopCount = order.pickup_stops.length;

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black tracking-tight text-slate-900">
              {order.order_number}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-700 ring-1 ring-inset ring-slate-200">
              {order.zone_name}
            </span>
            <OrderStatusPill status={order.status} />
            {urgent && (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-200">
                Waiting {age}
              </span>
            )}
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Clock3 size={12} aria-hidden="true" />
              {age}
            </span>
            <span className="inline-flex items-center gap-1">
              <Store size={12} aria-hidden="true" />
              {formatNumber(stopCount)} pickup {stopCount === 1 ? "stop" : "stops"}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} aria-hidden="true" />
              {formatNumber(order.distance_km)} km
            </span>
            <span>{formatNumber(order.item_count)} item(s)</span>
          </p>
        </div>

        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-right ring-1 ring-inset ring-emerald-200">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            Collect COD
          </p>
          <p className="text-lg font-black text-emerald-900">
            {formatBdt(order.total_payable)}
          </p>
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
          Drop-off
        </p>
        <p className="mt-1 text-sm font-semibold text-slate-900">
          {order.customer_name}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
          {order.delivery_address}
        </p>
      </div>

      <div className="mt-3">
        <ClaimButton claiming={claiming} onClaim={() => onClaim(order.id)} />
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
  const dropoffNavigate = directionsHref(
    order.delivery_lat,
    order.delivery_lng,
    order.delivery_address,
  );
  const pickupPhase = order.status !== "out_for_delivery";

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black tracking-tight text-slate-900">
              {order.order_number}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-700 ring-1 ring-inset ring-slate-200">
              {order.zone_name}
            </span>
            <OrderStatusPill status={order.status} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {formatNumber(order.distance_km)} km · {ageLabel(order.created_at)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
            Collect COD
          </p>
          <p className="text-lg font-black text-slate-900">
            {formatBdt(order.total_payable)}
          </p>
        </div>
      </div>

      <div className="mt-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
          Stop-by-stop pickup
        </p>
        {order.pickup_stops.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Pickup details are being prepared by admin. Check the parcel before
            leaving the hub.
          </div>
        ) : (
          <div className="space-y-2">
            {order.pickup_stops.map((stop, index) => (
              <StopCard
                key={`${stop.kind}-${stop.label}-${index}`}
                stop={stop}
                index={index}
              />
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 bg-white px-3 py-3">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
          Customer drop-off
        </p>
        <p className="mt-1 text-sm font-bold text-slate-900">
          {order.customer_name}
        </p>
        <p className="mt-0.5 text-xs text-slate-600">{order.delivery_address}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <a
            href={`tel:${order.customer_phone}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <Phone size={14} aria-hidden="true" />
            Call customer
          </a>
          <a
            href={dropoffNavigate}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <Navigation size={14} aria-hidden="true" />
            Navigate
          </a>
          <span className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-900 ring-1 ring-inset ring-emerald-200">
            <Wallet size={14} aria-hidden="true" />
            Collect {formatBdt(order.total_payable)}
          </span>
        </div>
      </div>

      {pickupPhase ? (
        <div className="mt-3 rounded-2xl border border-brand-200 bg-brand-50 p-3">
          <p className="mb-2 text-xs font-semibold text-brand-900">
            {order.status === "pending" ||
            order.status === "confirmed" ||
            order.status === "preparing"
              ? "Admin is still packing. Confirm pickup only when every item is in your hand — this starts the customer’s live tracking."
              : "Collected all items? Start the trip so the customer sees you on the way."}
          </p>
          <PickupForm
            orderId={order.id}
            onSuccess={() =>
              onChanged(
                "Pickup confirmed. The customer can now follow you live on the map.",
              )
            }
          />
        </div>
      ) : (
        <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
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
    </article>
  );
}

export default function RiderDispatch({
  initialPool,
  initialMine,
  riderName,
  initialError,
}: {
  initialPool: RiderPoolOrder[];
  initialMine: RiderMyOrdersPayload;
  riderName: string | null;
  initialError: string | null;
}) {
  const router = useRouter();
  const activeSectionRef = useRef<HTMLElement | null>(null);
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  const [pool, setPool] = useState(initialPool);
  const [mine, setMine] = useState(initialMine);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(initialError);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [claimingOrderId, setClaimingOrderId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [riderFix, setRiderFix] = useState<RiderFix | null>(null);
  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(
    initialMine.active[0]?.id ?? null,
  );
  const knownPoolIds = useRef<Set<string>>(new Set(initialPool.map((o) => o.id)));
  const initialized = useRef(false);
  const claimingRef = useRef<string | null>(null);
  const optimisticClaimsRef = useRef<Map<string, RiderActiveOrder>>(new Map());

  const refresh = useCallback(async (silent: boolean) => {
    if (!silent) {
      setRefreshing(true);
    }

    try {
      const result = await loadRiderDispatch();
      const nextIds = new Set(result.pool.map((order) => order.id));

      if (initialized.current) {
        const hasNew = result.pool.some(
          (order) => !knownPoolIds.current.has(order.id),
        );
        if (hasNew && typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate([200, 100, 200]);
        }
      }

      knownPoolIds.current = nextIds;
      initialized.current = true;

      // A refresh can land while the claim RPC is still committing. Merge
      // optimistic claims and filter them from the pool so the card never
      // flickers back to "Claim Order" after a successful claim.
      const serverActiveIds = new Set(result.mine.active.map((order) => order.id));

      for (const id of [...optimisticClaimsRef.current.keys()]) {
        const onServer = serverActiveIds.has(id);
        const stillInPool = nextIds.has(id);
        if (onServer && !stillInPool) {
          optimisticClaimsRef.current.delete(id);
        }
      }

      const optimisticIds = new Set(optimisticClaimsRef.current.keys());
      const optimisticActive = [
        ...optimisticClaimsRef.current.values(),
      ].filter((order) => !serverActiveIds.has(order.id));

      setPool(result.pool.filter((order) => !optimisticIds.has(order.id)));
      setMine({
        ...result.mine,
        active: [...optimisticActive, ...result.mine.active],
      });
      setLastUpdated(new Date());
      setLoadError(result.error);
    } catch {
      setLoadError(
        "Could not refresh deliveries. Check your connection and retry.",
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  const seedRiderLocation = useCallback((orderId: string) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationNotice(
        "This browser cannot share GPS. The customer map will show you at the Zingo hub until your device supports location.",
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const supabase = supabaseRef.current ?? createClient();
        supabaseRef.current = supabase;

        void pushRiderLocationRpc(supabase, {
          orderId,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          heading: position.coords.heading,
        }).then(({ error }) => {
          setLocationNotice(
            error
              ? `Order claimed, but the first GPS ping failed: ${error.message}`
              : null,
          );
        });
      },
      (error) => {
        setLocationNotice(
          error.code === error.PERMISSION_DENIED
            ? "Location permission is blocked. Allow it for this site so the customer can see you live on the map."
            : "Could not read your GPS fix. Move to an open area and keep location on.",
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 3000 },
    );
  }, []);

  useEffect(() => {
    initialized.current = true;
    const id = window.setInterval(() => {
      if (claimingRef.current !== null) {
        return;
      }
      void refresh(true);
    }, POOL_REFRESH_MS);

    return () => window.clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (!successMessage) {
      return;
    }

    const id = window.setTimeout(() => setSuccessMessage(null), 4500);
    return () => window.clearTimeout(id);
  }, [successMessage]);

  // Keep the focused map on a delivery that still exists.
  useEffect(() => {
    if (
      focusedOrderId &&
      mine.active.some((order) => order.id === focusedOrderId)
    ) {
      return;
    }

    setFocusedOrderId(mine.active[0]?.id ?? null);
  }, [mine.active, focusedOrderId]);

  const activeCount = mine.active.length;
  const pendingCash = mine.cash.pending_total;
  const cashLimit = mine.cash.limit || 5000;
  const deliveredToday = mine.delivered_today;
  const collectedToday = deliveredToday.reduce(
    (sum, order) => sum + order.total_payable,
    0,
  );

  const focusedOrder = useMemo(
    () =>
      mine.active.find((order) => order.id === focusedOrderId) ??
      mine.active[0] ??
      null,
    [mine.active, focusedOrderId],
  );

  const mapHub = useMemo(() => hubPoint(focusedOrder), [focusedOrder]);
  const mapStops = useMemo(() => routeStops(focusedOrder), [focusedOrder]);
  const mapDropoff = useMemo<MapPoint | null>(() => {
    if (!focusedOrder) {
      return null;
    }

    return pointFrom(focusedOrder.delivery_lat, focusedOrder.delivery_lng);
  }, [focusedOrder]);

  const mapNextTarget = useMemo<MapPoint | null>(() => {
    if (!focusedOrder) {
      return null;
    }

    if (focusedOrder.status === "out_for_delivery") {
      return mapDropoff ?? mapHub;
    }

    return mapStops[0] ?? mapHub;
  }, [focusedOrder, mapDropoff, mapHub, mapStops]);

  const mapNextLabel =
    focusedOrder?.status === "out_for_delivery"
      ? "customer"
      : focusedOrder && mapStops.length > 0
        ? "pickup"
        : "hub";

  const handleClaim = async (orderId: string) => {
    if (claimingOrderId !== null) {
      return;
    }

    setClaimingOrderId(orderId);
    claimingRef.current = orderId;
    setClaimError(null);
    setSuccessMessage(null);

    const claimed = pool.find((order) => order.id === orderId) ?? null;

    try {
      const form = new FormData();
      form.set("order_id", orderId);
      const result = await claimOrder({ error: null, success: null }, form);

      if (result.error) {
        setClaimError(result.error);
        await refresh(true);
        return;
      }

      // Optimistic: drop it from the pool and show it under Active instantly.
      setPool((current) => current.filter((order) => order.id !== orderId));

      if (claimed) {
        const optimistic: RiderActiveOrder = { ...claimed };
        optimisticClaimsRef.current.set(orderId, optimistic);
        setMine((current) => ({
          ...current,
          active: current.active.some((order) => order.id === orderId)
            ? current.active
            : [optimistic, ...current.active],
        }));
        setFocusedOrderId(orderId);
      }

      setSuccessMessage(result.success ?? "Order claimed.");
      setClaimError(null);

      // Refresh both RPC lists before releasing the claim button.
      await refresh(true);
      router.refresh();

      seedRiderLocation(orderId);

      window.setTimeout(() => {
        const section = activeSectionRef.current;
        if (!section) {
          return;
        }
        section.scrollIntoView({ behavior: "smooth", block: "start" });
        section.focus({ preventScroll: true });
      }, 120);
    } catch {
      setClaimError(
        "Could not reach the server while claiming. Check your connection and try again.",
      );
      await refresh(true);
    } finally {
      claimingRef.current = null;
      setClaimingOrderId(null);
    }
  };

  const onOrderChanged = (message: string) => {
    setSuccessMessage(message);
    router.refresh();
    void refresh(true);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-600">
            Rider dispatch
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
            {riderName ? `Hi, ${riderName}` : "Your deliveries"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Claim orders, follow the road route, collect COD.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh(false)}
          disabled={refreshing}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw
            size={15}
            className={refreshing ? "animate-spin" : ""}
            aria-hidden="true"
          />
          {refreshing ? "Refreshing" : "Refresh"}
        </button>
      </div>

      {claimError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800 shadow-sm"
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{claimError}</p>
          <button
            type="button"
            onClick={() => setClaimError(null)}
            aria-label="Dismiss claim error"
            className="rounded-lg p-1 text-red-700 transition hover:bg-red-100"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800 shadow-sm"
        >
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{loadError}</p>
          <button
            type="button"
            onClick={() => setLoadError(null)}
            aria-label="Dismiss loading error"
            className="rounded-lg p-1 text-red-700 transition hover:bg-red-100"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {locationNotice && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 shadow-sm">
          <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{locationNotice}</p>
          <button
            type="button"
            onClick={() => setLocationNotice(null)}
            aria-label="Dismiss location notice"
            className="rounded-lg p-1 text-amber-800 transition hover:bg-amber-100"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {successMessage}
        </div>
      )}

      <div className="mt-4">
        <RiderLiveGps
          orders={mine.active}
          cashHeld={pendingCash}
          cashLimit={cashLimit}
          onFixChange={setRiderFix}
        />
      </div>

      {activeCount === 0 && (
        <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center">
          <Truck size={26} className="mx-auto text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-slate-900">
            No active deliveries
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            Claim an order from the pool below to start earning.
          </p>
        </div>
      )}

      {activeCount > 0 && (
        <section
          ref={activeSectionRef}
          aria-labelledby="rider-active-heading"
          tabIndex={-1}
          className="mt-5 scroll-mt-16 outline-none"
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="rider-active-heading"
                className="text-base font-black tracking-tight text-slate-900"
              >
                My Active Deliveries
              </h2>
              <p className="text-xs text-slate-500">
                {activeCount} / {MAX_ACTIVE_ORDERS} slots used · admin-assigned
                orders appear here too.
              </p>
            </div>
            <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-black text-brand-700 ring-1 ring-inset ring-brand-200">
              Live route
            </span>
          </div>

          {mine.active.length > 1 && (
            <div className="mt-2 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {mine.active.map((order) => (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => setFocusedOrderId(order.id)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    focusedOrder?.id === order.id
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-brand-300"
                  }`}
                >
                  {order.order_number}
                </button>
              ))}
            </div>
          )}

          {focusedOrder && (
            <div className="mt-2">
              <RiderRouteMap
                rider={
                  riderFix
                    ? { lat: riderFix.lat, lng: riderFix.lng }
                    : null
                }
                hub={mapHub}
                stops={mapStops}
                dropoff={mapDropoff}
                dropoffLabel={focusedOrder.customer_name}
                nextTarget={mapNextTarget}
                nextLabel={mapNextLabel}
                className="h-60 w-full sm:h-72"
              />
            </div>
          )}

          <div className="mt-3 space-y-3">
            {mine.active.map((order) => (
              <ActiveOrderCard
                key={order.id}
                order={order}
                onChanged={onOrderChanged}
              />
            ))}
          </div>
        </section>
      )}

      <section
        aria-labelledby="rider-pool-heading"
        className="mt-6 scroll-mt-16"
      >
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="rider-pool-heading"
              className="text-base font-black tracking-tight text-slate-900"
            >
              Available Rider Pool
            </h2>
            <p className="text-xs text-slate-500">
              Auto-refreshes every 8 seconds
              {lastUpdated
                ? ` · Updated ${lastUpdated.toLocaleTimeString()}`
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-inset ring-slate-200">
              {formatNumber(pool.length)} unclaimed
            </span>
            <button
              type="button"
              onClick={() => void refresh(false)}
              disabled={refreshing}
              aria-label="Refresh rider pool"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                size={15}
                className={refreshing ? "animate-spin" : ""}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-3">
          {pool.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
              <Bike size={28} className="mx-auto text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-bold text-slate-900">
                No orders in the pool
              </p>
              <p className="mt-1 text-xs text-slate-600">
                New confirmed orders appear here automatically.
              </p>
            </div>
          ) : (
            pool.map((order) => (
              <PoolCard
                key={order.id}
                order={order}
                claiming={claimingOrderId === order.id}
                onClaim={handleClaim}
              />
            ))
          )}
        </div>
      </section>

      <section className="mt-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-black tracking-tight text-slate-900">
              Today&apos;s Completed Deliveries
            </h2>
            <p className="text-xs text-slate-500">
              {formatNumber(deliveredToday.length)} delivered ·{" "}
              {formatBdt(collectedToday)} collected in cash
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-700 ring-1 ring-inset ring-emerald-200">
            <CheckCircle2 size={12} aria-hidden="true" />
            COD held {formatBdt(pendingCash)}
          </span>
        </div>

        <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {deliveredToday.length === 0 ? (
            <p className="text-sm text-slate-600">
              No deliveries completed today yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {deliveredToday.map((order) => (
                <li
                  key={order.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {order.order_number}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {order.customer_name} · {order.zone_name}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black text-slate-900">
                      {formatBdt(order.total_payable)}
                    </p>
                    <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 size={12} aria-hidden="true" />
                      Delivered
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
            <p className="flex items-center gap-1.5 font-bold">
              <Banknote size={14} aria-hidden="true" />
              Cash limit {formatBdt(cashLimit)}
            </p>
            <p className="mt-1">
              Keep COD cash under {formatBdt(cashLimit)}. Deposit with the admin
              COD desk before claiming more orders.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
