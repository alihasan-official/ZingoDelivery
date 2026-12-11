"use client";

import {
  Bike,
  ChevronDown,
  Clock3,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Route,
  Wallet,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
      <div className="flex h-56 w-full animate-pulse items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-xs font-medium text-slate-500 sm:h-64">
        Loading live map…
      </div>
    ),
  },
);

const STAGES = ["Confirmed", "Preparing", "On the way", "Delivered"] as const;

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

export default function LiveTrackingMap({
  orderNumber,
  customerPhone,
}: {
  orderNumber: string;
  customerPhone: string;
}) {
  const [tracking, setTracking] = useState<LiveOrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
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
    const timer = window.setInterval(() => void load(), 5000);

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
  }, [tracking?.hub_lat, tracking?.hub_lng]);

  const customerPoint = useMemo<MapPoint | null>(() => {
    if (
      tracking === null ||
      tracking.delivery_lat === null ||
      tracking.delivery_lng === null
    ) {
      return null;
    }

    return { lat: tracking.delivery_lat, lng: tracking.delivery_lng };
  }, [tracking?.delivery_lat, tracking?.delivery_lng]);

  const riderPoint = useMemo<MapPoint | null>(() => {
    if (
      tracking === null ||
      tracking.rider_lat === null ||
      tracking.rider_lng === null
    ) {
      return null;
    }

    return { lat: tracking.rider_lat, lng: tracking.rider_lng };
  }, [tracking?.rider_lat, tracking?.rider_lng]);

  const riderAge = tracking ? agoLabel(tracking.rider_location_updated_at) : null;
  const riderStale =
    tracking?.rider_location_updated_at !== null &&
    tracking?.rider_location_updated_at !== undefined &&
    Date.now() - new Date(tracking.rider_location_updated_at).getTime() >
      120_000;

  const fromPoint = riderPoint ?? hubPoint;
  const currentStage = tracking ? stageIndex(tracking.status) : -1;
  const finished =
    tracking?.status === "delivered" || tracking?.status === "cancelled";
  const active = tracking !== null && !finished && tracking.status !== "cancelled";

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

  const toggle = useCallback(() => setOpen((value) => !value), []);

  if (loading && !tracking) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Connecting live tracking…
          </span>
        </div>
        <div className="mt-2 h-40 animate-pulse rounded-xl bg-slate-100" />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">
            <span
              className="zingo-live-pulse text-emerald-500"
              aria-hidden="true"
            />
            Live tracking
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
            {orderNumber}
            {tracking && <OrderStatusPill status={tracking.status} />}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {tracking && active && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200">
              <Wallet size={11} aria-hidden="true" />
              Keep {formatBdt(tracking.total_payable)} ready
            </span>
          )}
          <button
            type="button"
            onClick={toggle}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
            aria-label={open ? "Hide live tracking" : "Show live tracking"}
            aria-expanded={open}
          >
            <ChevronDown
              size={16}
              className={`transition-transform ${open ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
          <p className="text-xs font-medium text-amber-800">{error}</p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setLoading(true);
              setRefreshKey((value) => value + 1);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
          >
            <RefreshCw size={12} aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {open && (
        <>
          {tracking ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {routeState && !finished && (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white">
                    <Clock3 size={11} aria-hidden="true" />
                    {routeState.etaMin} min
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-inset ring-slate-200">
                    <Route size={11} aria-hidden="true" />
                    {formatNumber(routeState.distanceKm)} km
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                      routeState.source === "osrm"
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                        : "bg-amber-50 text-amber-700 ring-amber-200"
                    }`}
                  >
                    {routeState.source === "osrm" ? "OSRM route" : "Approx route"}
                  </span>
                </>
              )}
              {tracking.zone_name && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
                  <MapPin size={11} aria-hidden="true" />
                  {tracking.zone_name}
                </span>
              )}
            </div>
          ) : null}

          <div className="mt-3">
            {tracking && hubPoint && customerPoint ? (
              <LiveTrackingMapInner
                hub={hubPoint}
                customer={customerPoint}
                rider={riderPoint}
                riderStale={riderStale}
                route={routeState?.geometry ?? null}
                routeFallback={routeState?.source === "fallback"}
              />
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
                <MapPin
                  size={24}
                  className="mx-auto text-slate-400"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-bold text-slate-700">
                  No map pin on this order
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  The rider will follow the delivery address you entered.
                </p>
              </div>
            )}
          </div>

          {tracking && (
            <div className="mt-3">
              <div className="relative">
                <div className="absolute left-[12.5%] right-[12.5%] top-[5px] h-0.5 rounded-full bg-slate-200" />
                <div className="relative grid grid-cols-4 gap-1">
                  {STAGES.map((label, index) => {
                    const done = currentStage >= index;
                    const current = currentStage === index;

                    return (
                      <div
                        key={label}
                        className="flex flex-col items-center gap-1 text-center"
                      >
                        <span
                          className={`relative flex h-3 w-3 items-center justify-center rounded-full ring-4 ${
                            tracking.status === "cancelled"
                              ? "bg-red-400 ring-red-50"
                              : done
                                ? "bg-emerald-600 ring-emerald-50"
                                : "bg-slate-300 ring-white"
                          }`}
                        >
                          {current && tracking.status !== "cancelled" && (
                            <span
                              className="zingo-live-pulse text-emerald-500"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span
                          className={`text-[10px] leading-tight ${
                            current
                              ? "font-black text-slate-900"
                              : done
                                ? "font-semibold text-slate-600"
                                : "text-slate-400"
                          }`}
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tracking && active && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              {tracking.rider_name || tracking.rider_phone ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                      <Bike size={17} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {tracking.rider_name ?? "Your rider"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {riderPoint
                          ? riderStale
                            ? `Last location ${riderAge ?? "a while ago"}`
                            : `GPS updated ${riderAge ?? "just now"}`
                          : "Waiting for rider GPS…"}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {tracking.rider_phone && (
                      <a
                        href={`tel:${tracking.rider_phone}`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                      >
                        <Phone size={13} aria-hidden="true" />
                        Call rider
                      </a>
                    )}
                    {customerPoint && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${customerPoint.lat},${customerPoint.lng}&travelmode=driving`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                      >
                        <Navigation size={13} aria-hidden="true" />
                        Directions
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                    <Bike size={15} aria-hidden="true" />
                  </span>
                  <p>
                    <span className="font-semibold text-slate-800">
                      Finding a rider
                    </span>{" "}
                    — this map updates automatically once someone accepts.
                  </p>
                </div>
              )}
            </div>
          )}

          {tracking && finished && (
            <p className="mt-2 text-[11px] text-slate-500">
              {tracking.status === "delivered"
                ? "Delivered. Live tracking has ended."
                : "This order was cancelled. Live tracking has ended."}
            </p>
          )}

          {!tracking && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
              Live tracking is unavailable for this order right now.
            </div>
          )}
        </>
      )}

      {!tracking && !error && loading && hubPoint === null && (
        <div className="mt-2 h-24 animate-pulse rounded-xl bg-slate-100" />
      )}
    </div>
  );
}
