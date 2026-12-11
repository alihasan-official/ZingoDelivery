"use client";

import {
  Bike,
  Clock3,
  Phone,
  RefreshCw,
  Route,
  Wallet,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";

import type { MapPoint } from "@/components/map/mapConfig";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { haversineKm } from "@/lib/delivery/geo";
import { parseLiveOrderTracking } from "@/lib/orders/tracking";
import { createClient } from "@/lib/supabase/client";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { LiveOrderTracking, OrderStatus } from "@/types/database";

const LiveTrackingMapInner = dynamic(
  () => import("@/components/maps/LiveTrackingMapInner"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full animate-pulse items-center justify-center bg-surface-2 text-xs font-medium text-muted">
        Loading live map…
      </div>
    ),
  },
);

const STAGES = ["Placed", "Preparing", "On the Way", "Delivered"] as const;

const ACTIVE_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
];

type RouteResult = {
  geometry: [number, number][];
  distanceKm: number;
  etaMin: number;
  source: "osrm" | "fallback";
};

type OsrmCoordinate = [number, number];

type OsrmResponse = {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: { coordinates?: OsrmCoordinate[] };
  }[];
};

function stageIndex(status: OrderStatus): number {
  switch (status) {
    case "pending":
    case "confirmed":
      return 0;
    case "preparing":
    case "ready_for_pickup":
      return 1;
    case "out_for_delivery":
      return 2;
    case "delivered":
      return 3;
    default:
      return -1;
  }
}

function fallbackRoute(from: MapPoint, to: MapPoint): RouteResult {
  const distanceKm = haversineKm(from.lat, from.lng, to.lat, to.lng) * 1.35;

  return {
    geometry: [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ],
    distanceKm,
    etaMin: Math.max(1, Math.round((distanceKm / 22) * 60)),
    source: "fallback",
  };
}

async function fetchRoute(from: MapPoint, to: MapPoint): Promise<RouteResult> {
  const fallback = fallbackRoute(from, to);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);

  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${from.lng},${from.lat};${to.lng},${to.lat}` +
      "?overview=full&geometries=geojson&alternatives=false&steps=false";

    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!response.ok) {
      return fallback;
    }

    const data = (await response.json()) as OsrmResponse;
    const route = data.code === "Ok" ? data.routes?.[0] : undefined;
    const coordinates = route?.geometry?.coordinates;

    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      return fallback;
    }

    const geometry: [number, number][] = [];

    for (const coordinate of coordinates) {
      if (
        Array.isArray(coordinate) &&
        typeof coordinate[0] === "number" &&
        typeof coordinate[1] === "number"
      ) {
        geometry.push([coordinate[1], coordinate[0]]);
      }
    }

    if (geometry.length < 2) {
      return fallback;
    }

    const distanceKm =
      typeof route?.distance === "number" && route.distance > 0
        ? route.distance / 1000
        : fallback.distanceKm;
    const etaMin =
      typeof route?.duration === "number" && route.duration > 0
        ? route.duration / 60
        : fallback.etaMin;

    return {
      geometry,
      distanceKm,
      etaMin: Math.max(1, Math.round(etaMin)),
      source: "osrm",
    };
  } catch {
    return fallback;
  } finally {
    window.clearTimeout(timer);
  }
}

function agoLabel(iso: string | null): string | null {
  if (!iso) {
    return null;
  }

  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return "just now";
  }

  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) {
    return `${seconds}s ago`;
  }

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

function headlineFor(
  tracking: LiveOrderTracking,
  route: RouteResult | null,
  riderAssigned: boolean,
): { title: string; detail: string } {
  switch (tracking.status) {
    case "pending":
      return {
        title: "Order received",
        detail: "We are confirming your order with the Zingo hub.",
      };
    case "confirmed":
      return riderAssigned
        ? {
            title: "Rider assigned",
            detail: "Heading to pickup — your delivery partner is on the way to the hub.",
          }
        : {
            title: "Order confirmed",
            detail: "Your items are being gathered for packing.",
          };
    case "preparing":
      return riderAssigned
        ? {
            title: "Rider assigned",
            detail: "Heading to pickup — your delivery partner will collect it at the hub.",
          }
        : {
            title: "Preparing your order",
            detail: "The Zingo hub is packing your items right now.",
          };
    case "ready_for_pickup":
      return riderAssigned
        ? {
            title: "Rider assigned",
            detail: "Heading to pickup — collecting your order at the Zingo hub.",
          }
        : {
            title: "Waiting for a nearby rider",
            detail: "We are assigning the closest Zingo delivery partner.",
          };
    case "out_for_delivery":
      return {
        title: "On the way",
        detail: route
          ? `Rider is on the way to you! Arriving in ~${route.etaMin} mins (${formatNumber(
              route.distanceKm,
            )} km)`
          : "Rider is on the way to you!",
      };
    case "delivered":
      return {
        title: "Delivered — enjoy!",
        detail: "Thanks for ordering with ZingoDelivery.",
      };
    case "cancelled":
      return {
        title: "Order cancelled",
        detail: "This order was cancelled. No cash is due.",
      };
  }
}

export default function OrderTrackingHero({
  orderNumber,
  customerPhone,
}: {
  orderNumber: string;
  customerPhone: string;
}) {
  const [tracking, setTracking] = useState<LiveOrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [routeState, setRouteState] = useState<RouteResult | null>(null);
  const routeCacheRef = useRef<{
    from: MapPoint;
    to: MapPoint;
    at: number;
    result: RouteResult;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    async function load() {
      const { data, error: rpcError } = await supabase.rpc(
        "get_live_order_tracking",
        {
          p_phone: customerPhone,
          p_order_number: orderNumber,
        },
      );

      if (cancelled) {
        return;
      }

      if (rpcError) {
        setError("Live tracking will resume shortly. Check your connection.");
        setLoading(false);
        return;
      }

      const parsed = parseLiveOrderTracking(data);

      if (!parsed) {
        setError("Live tracking could not read this order.");
        setLoading(false);
        return;
      }

      setTracking(parsed);
      setError(null);
      setLoading(false);
    }

    void load();
    const timer = window.setInterval(() => void load(), 4000);

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [customerPhone, orderNumber, refreshKey]);

  const hubPoint = useMemo<MapPoint | null>(() => {
    if (tracking === null) {
      return null;
    }

    return { lat: tracking.hub_lat, lng: tracking.hub_lng };
  }, [tracking]);

  const customerPoint = useMemo<MapPoint | null>(() => {
    if (
      tracking === null ||
      tracking.delivery_lat === null ||
      tracking.delivery_lng === null
    ) {
      return null;
    }

    return { lat: tracking.delivery_lat, lng: tracking.delivery_lng };
  }, [tracking]);

  const riderPoint = useMemo<MapPoint | null>(() => {
    if (tracking === null) {
      return null;
    }

    if (tracking.rider_lat !== null && tracking.rider_lng !== null) {
      return { lat: tracking.rider_lat, lng: tracking.rider_lng };
    }

    // Show the assigned rider at the hub until their first GPS ping arrives so
    // the customer sees a rider marker and route immediately after assignment.
    if (tracking.rider_assigned) {
      return { lat: tracking.hub_lat, lng: tracking.hub_lng };
    }

    return null;
  }, [tracking]);

  const riderAssigned = tracking?.rider_assigned ?? false;
  const riderHasFix =
    tracking?.rider_lat !== null && tracking?.rider_lng !== null;

  const riderAge = tracking ? agoLabel(tracking.rider_location_updated_at) : null;
  const riderStale =
    tracking?.rider_location_updated_at !== null &&
    tracking?.rider_location_updated_at !== undefined &&
    Date.now() - new Date(tracking.rider_location_updated_at).getTime() >
      120_000;

  const fromPoint = riderPoint ?? hubPoint;
  const active = tracking !== null && ACTIVE_STATUSES.includes(tracking.status);
  const currentStage = tracking ? stageIndex(tracking.status) : -1;
  const headline = tracking
    ? headlineFor(tracking, routeState, riderAssigned)
    : { title: "Connecting live tracking", detail: "Loading your delivery status…" };

  useEffect(() => {
    if (!fromPoint || !customerPoint) {
      setRouteState(null);
      return;
    }

    const now = Date.now();
    const cache = routeCacheRef.current;

    if (
      cache &&
      cache.to.lat === customerPoint.lat &&
      cache.to.lng === customerPoint.lng &&
      haversineKm(
        cache.from.lat,
        cache.from.lng,
        fromPoint.lat,
        fromPoint.lng,
      ) < 0.08 &&
      now - cache.at < 15_000
    ) {
      setRouteState(cache.result);
      return;
    }

    let cancelled = false;
    void fetchRoute(fromPoint, customerPoint).then((result) => {
      if (cancelled) {
        return;
      }

      routeCacheRef.current = {
        from: fromPoint,
        to: customerPoint,
        at: Date.now(),
        result,
      };
      setRouteState(result);
    });

    return () => {
      cancelled = true;
    };
  }, [fromPoint, customerPoint]);

  return (
    <div className="relative">
      <div className="relative h-[340px] w-full overflow-hidden rounded-b-4xl bg-surface-2 shadow-soft sm:h-[420px]">
        {tracking && hubPoint ? (
          <LiveTrackingMapInner
            hub={hubPoint}
            customer={customerPoint}
            rider={riderPoint}
            riderStale={riderStale}
            route={routeState?.geometry ?? null}
            routeFallback={routeState?.source === "fallback"}
            mapClassName="h-full w-full"
            recenterClassName="bottom-9 right-3"
            showLiveBadge={false}
          />
        ) : (
          <>
            <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-surface-2 via-surface to-surface-2" />
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 px-6 text-center">
              <span className="glass inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold text-muted shadow-sm">
                <RefreshCw
                  size={13}
                  className={error ? "" : "animate-spin"}
                  aria-hidden="true"
                />
                {error ? "Reconnecting live map…" : "Connecting live tracking…"}
              </span>
            </div>
          </>
        )}

        <div className="pointer-events-none absolute left-3 top-3 z-[500] inline-flex items-center gap-1.5 rounded-full bg-ink/80 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-white shadow-sm backdrop-blur">
          <span className="zingo-live-pulse text-brand-400" aria-hidden="true" />
          Live tracking
        </div>
      </div>

      <div className="relative z-10 mx-3 -mt-6 rounded-3xl border border-line bg-surface p-4 shadow-lift sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-brand-700 dark:text-brand-300">
              Order {orderNumber}
            </p>
            <h2 className="mt-1 text-xl font-black leading-tight tracking-tight text-content sm:text-2xl">
              {headline.title}
            </h2>
            <p className="mt-1 text-sm text-muted">{headline.detail}</p>
          </div>

          {active && routeState ? (
            <span className="shrink-0 rounded-2xl bg-gradient-to-b from-brand-500 to-brand-600 px-3 py-2 text-center text-white shadow-glow">
              <span className="block text-[9px] font-bold uppercase tracking-[0.12em] text-white/80">
                ETA
              </span>
              <span className="block text-lg font-black leading-none">
                ~{routeState.etaMin}m
              </span>
            </span>
          ) : tracking ? (
            <span className="shrink-0">
              <OrderStatusPill status={tracking.status} />
            </span>
          ) : null}
        </div>

        {tracking && (
          <div className="mt-4 flex items-end gap-1.5">
            {STAGES.map((label, index) => {
              const done = currentStage >= index;
              const current = active && currentStage === index;

              return (
                <div key={label} className="flex-1">
                  <div
                    className={`relative h-1.5 rounded-full ${
                      done
                        ? "bg-gradient-to-r from-brand-500 to-brand-600"
                        : "bg-surface-2"
                    }`}
                  >
                    {current && (
                      <span
                        className="absolute inset-0 animate-pulse rounded-full bg-brand-400 shadow-[0_0_12px_2px_rgba(16,185,129,0.55)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p
                    className={`mt-1.5 text-[10px] leading-tight ${
                      current
                        ? "font-black text-brand-700 dark:text-brand-300"
                        : done
                          ? "font-semibold text-muted"
                          : "text-subtle"
                    }`}
                  >
                    {label}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {routeState && tracking && active && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-content px-2.5 py-1 text-[11px] font-bold text-surface">
              <Clock3 size={11} aria-hidden="true" />
              {routeState.etaMin} min
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-muted">
              <Route size={11} aria-hidden="true" />
              {formatNumber(routeState.distanceKm)} km
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                routeState.source === "osrm"
                  ? "bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-950/50 dark:text-brand-300 dark:ring-brand-900"
                  : "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900"
              }`}
            >
              {routeState.source === "osrm" ? "OSRM route" : "Approx route"}
            </span>
          </div>
        )}

        {active && (
          <div className="mt-3">
            {riderAssigned ? (
              <div className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50/70 p-3 dark:border-brand-900 dark:bg-brand-950/40">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-glow">
                  <Bike size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-content">
                    {tracking?.rider_name ?? "Your rider"}
                  </p>
                  <p className="text-[11px] font-bold text-brand-700 dark:text-brand-300">
                    Zingo Delivery Partner
                  </p>
                  <p className="text-[11px] text-subtle">
                    {riderHasFix
                      ? riderStale
                        ? `Last GPS ${riderAge ?? "a while ago"}`
                        : `GPS live · ${riderAge ?? "just now"}`
                      : "At the Zingo hub · live GPS starts on pickup"}
                  </p>
                </div>
                {tracking?.rider_phone && (
                  <a
                    href={`tel:${tracking.rider_phone}`}
                    className="btn btn-sm btn-primary shrink-0 px-3.5"
                  >
                    <Phone size={15} aria-hidden="true" />
                    <span className="hidden sm:inline">Call Rider</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 dark:border-amber-900 dark:bg-amber-950/40">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
                  <Bike size={17} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-content">
                    Finding a nearby rider
                  </p>
                  <p className="text-[11px] text-muted">
                    The map updates automatically once a rider accepts.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {tracking && active && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-muted">
            <Wallet
              size={14}
              className="text-brand-600 dark:text-brand-400"
              aria-hidden="true"
            />
            Keep {formatBdt(tracking.total_payable)} ready in cash.
          </div>
        )}

        {error && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/40">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
              {error}
            </p>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setLoading(true);
                setRefreshKey((value) => value + 1);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-surface px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/60"
            >
              <RefreshCw size={12} aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {!tracking && !error && loading && (
          <div className="mt-4 space-y-2">
            <div className="h-2 w-2/3 animate-pulse rounded-full bg-surface-2" />
            <div className="h-2 w-1/2 animate-pulse rounded-full bg-surface-2" />
          </div>
        )}
      </div>
    </div>
  );
}
