"use client";

import {
  Bike,
  Clock3,
  Loader2,
  MapPin,
  Navigation,
  Route,
  Satellite,
  ShieldAlert,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { MapPoint } from "@/components/map/mapConfig";
import { useOsrmRoute } from "@/lib/hooks/use-osrm-route";
import { createClient } from "@/lib/supabase/client";
import { formatNumber } from "@/lib/utils/format";
import type { RiderActiveOrder } from "@/types/database";

const RiderMiniMapInner = dynamic(
  () => import("@/components/maps/RiderMiniMapInner"),
  {
    ssr: false,
    loading: () => (
      <div className="h-44 w-full animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
    ),
  },
);

type GpsState = "starting" | "on" | "denied" | "unsupported" | "error";

type RiderFix = {
  lat: number;
  lng: number;
  accuracy: number | null;
};

const PUSH_INTERVAL_MS = 5000;

function directionsHref(target: RiderActiveOrder): string {
  if (target.delivery_lat !== null && target.delivery_lng !== null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${target.delivery_lat},${target.delivery_lng}&travelmode=driving`;
  }

  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    target.delivery_address,
  )}&travelmode=driving`;
}

export default function RiderLiveGps({
  orders,
}: {
  orders: RiderActiveOrder[];
}) {
  const [fix, setFix] = useState<RiderFix | null>(null);
  const [gpsState, setGpsState] = useState<GpsState>("starting");
  const [lastPushAt, setLastPushAt] = useState<Date | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);

  const fixRef = useRef<RiderFix | null>(null);
  const ordersRef = useRef<RiderActiveOrder[]>(orders);
  const pushInFlightRef = useRef(false);
  const lastPushAtRef = useRef(0);
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const pushLocation = useCallback(async () => {
    const current = fixRef.current;
    const activeOrders = ordersRef.current.filter((order) =>
      ["confirmed", "preparing", "ready_for_pickup", "out_for_delivery"].includes(
        order.status,
      ),
    );

    if (!current || activeOrders.length === 0 || pushInFlightRef.current) {
      return;
    }

    const now = Date.now();
    if (now - lastPushAtRef.current < 4000) {
      return;
    }
    lastPushAtRef.current = now;

    pushInFlightRef.current = true;
    setPushing(true);

    try {
      const supabase = supabaseRef.current ?? createClient();
      supabaseRef.current = supabase;
      const results = await Promise.all(
        activeOrders.map((order) =>
          supabase.rpc("update_rider_location", {
            p_order_id: order.id,
            p_lat: current.lat,
            p_lng: current.lng,
          }),
        ),
      );

      const failure = results.find((result) => result.error);

      if (failure?.error) {
        const message = failure.error.message ?? "";
        if (/authentication required|session/i.test(message)) {
          setPushError("Your session expired. Log in again to keep GPS live.");
        } else if (/not assigned|no longer active/i.test(message)) {
          setPushError("A delivery ended. GPS is still on for your other orders.");
        } else {
          setPushError("GPS is on, but the last update did not reach the server.");
        }
        return;
      }

      setPushError(null);
      setLastPushAt(new Date());
    } catch {
      setPushError("GPS is on, but the last update did not reach the server.");
    } finally {
      pushInFlightRef.current = false;
      setPushing(false);
    }
  }, []);

  // Watch the rider's position while at least one order is active.
  useEffect(() => {
    if (orders.length === 0) {
      setFix(null);
      fixRef.current = null;
      setGpsState("starting");
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsState("unsupported");
      return;
    }

    setGpsState("starting");
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const next: RiderFix = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Number.isFinite(position.coords.accuracy)
            ? position.coords.accuracy
            : null,
        };

        fixRef.current = next;
        setFix(next);
        setGpsState("on");
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setGpsState("denied");
          return;
        }

        setGpsState((current) => (current === "on" ? "on" : "error"));
      },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [orders.length]);

  // Push the latest fix to every active order on a fixed cadence.
  useEffect(() => {
    if (orders.length === 0) {
      return;
    }

    void pushLocation();
    const id = window.setInterval(() => void pushLocation(), PUSH_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [orders.length, pushLocation]);

  // Share the first fix immediately instead of waiting for the next tick.
  useEffect(() => {
    if (fix) {
      void pushLocation();
    }
  }, [fix, pushLocation]);

  const activeOrders = useMemo(
    () => orders.filter((order) => order.status === "out_for_delivery"),
    [orders],
  );

  const mapTarget = useMemo(() => {
    const withDropOff = orders.find(
      (order) => order.delivery_lat !== null && order.delivery_lng !== null,
    );
    return withDropOff ?? orders[0] ?? null;
  }, [orders]);

  const customerPoint: MapPoint | null =
    mapTarget &&
    mapTarget.delivery_lat !== null &&
    mapTarget.delivery_lng !== null
      ? { lat: mapTarget.delivery_lat, lng: mapTarget.delivery_lng }
      : null;

  const riderPoint: MapPoint | null = fix ? { lat: fix.lat, lng: fix.lng } : null;
  const route = useOsrmRoute(riderPoint, customerPoint);

  if (orders.length === 0) {
    return null;
  }

  const stateCopy: Record<GpsState, string> = {
    starting: "Starting GPS…",
    on: "LIVE GPS ON",
    denied: "GPS permission denied",
    unsupported: "GPS not supported",
    error: "GPS signal weak",
  };

  return (
    <div className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full ${
              gpsState === "on"
                ? "bg-emerald-600 text-white"
                : "bg-white text-emerald-700 ring-1 ring-inset ring-emerald-300"
            }`}
          >
            {gpsState === "starting" || pushing ? (
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            ) : gpsState === "denied" ? (
              <ShieldAlert size={16} aria-hidden="true" />
            ) : (
              <Satellite size={16} aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-emerald-800">
              {gpsState === "on" && (
                <span
                  className="zingo-live-pulse text-emerald-500"
                  aria-hidden="true"
                />
              )}
              {stateCopy[gpsState]}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-900/80">
              {fix
                ? `${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}${
                    fix.accuracy !== null
                      ? ` · ±${Math.round(fix.accuracy)}m`
                      : ""
                  }`
                : "Waiting for a location fix. Keep GPS on."}
              {lastPushAt
                ? ` · Sent ${lastPushAt.toLocaleTimeString()}`
                : ""}
            </p>
          </div>
        </div>

        <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 ring-1 ring-inset ring-emerald-300">
          {activeOrders.length} en route
        </span>
      </div>

      {gpsState === "denied" && (
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          Allow location access for this site in your browser settings so the
          customer can see you live.
        </p>
      )}

      {pushError && (
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {pushError}
        </p>
      )}

      {mapTarget && riderPoint && (
        <div className="mt-3">
          <RiderMiniMapInner
            rider={riderPoint}
            customer={customerPoint}
            route={route?.geometry ?? null}
            routeFallback={route?.source === "fallback"}
          />

          {route && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white">
                <Clock3 size={11} aria-hidden="true" />
                {route.etaMin} min
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                <Route size={11} aria-hidden="true" />
                {formatNumber(route.distanceKm)} km
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                  route.source === "osrm"
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                    : "bg-amber-50 text-amber-700 ring-amber-200"
                }`}
              >
                {route.source === "osrm" ? "OSRM route" : "Approx route"}
              </span>
            </div>
          )}
        </div>
      )}

      {mapTarget && (
        <div className="mt-2 flex flex-wrap gap-2">
          <a
            href={directionsHref(mapTarget)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-slate-800"
          >
            <Navigation size={14} aria-hidden="true" />
            Turn-by-turn to {mapTarget.order_number}
          </a>
          <span className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-800">
            <MapPin size={14} aria-hidden="true" />
            {mapTarget.zone_name}
          </span>
        </div>
      )}

      {!mapTarget && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-emerald-900/80">
          <Bike size={13} aria-hidden="true" />
          GPS is streaming to the customer map for your active deliveries.
        </p>
      )}
    </div>
  );
}
