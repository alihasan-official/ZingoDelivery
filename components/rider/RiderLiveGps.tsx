"use client";

import {
  Banknote,
  Bike,
  Loader2,
  Satellite,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { pushRiderLocation } from "@/lib/supabase/rider-location";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { RiderActiveOrder } from "@/types/database";

type GpsState = "starting" | "on" | "denied" | "unsupported" | "error";

export type RiderFix = {
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
};

const PUSH_INTERVAL_MS = 4000;
const MAX_ACTIVE_ORDERS = 2;

function accuracyLabel(accuracy: number | null): string {
  return accuracy === null ? "" : ` ±${Math.round(accuracy)}m`;
}

export default function RiderLiveGps({
  orders,
  cashHeld,
  cashLimit,
  onFixChange,
}: {
  orders: RiderActiveOrder[];
  cashHeld: number;
  cashLimit: number;
  onFixChange?: (fix: RiderFix | null) => void;
}) {
  const [fix, setFix] = useState<RiderFix | null>(null);
  const [gpsState, setGpsState] = useState<GpsState>("starting");
  const [lastPushAt, setLastPushAt] = useState<Date | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);

  const fixRef = useRef<RiderFix | null>(null);
  const ordersRef = useRef<RiderActiveOrder[]>(orders);
  const pushInFlightRef = useRef(false);
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  const onFixChangeRef = useRef(onFixChange);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    onFixChangeRef.current = onFixChange;
  }, [onFixChange]);

  const applyFix = useCallback((next: RiderFix | null) => {
    fixRef.current = next;
    setFix(next);
    onFixChangeRef.current?.(next);

    if (next) {
      setGpsState("on");
    }
  }, []);

  const toFix = useCallback(
    (position: GeolocationPosition): RiderFix => ({
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: Number.isFinite(position.coords.accuracy)
        ? position.coords.accuracy
        : null,
      heading: Number.isFinite(position.coords.heading)
        ? position.coords.heading
        : null,
    }),
    [],
  );

  const pushLocation = useCallback(async () => {
    const current = fixRef.current;
    const activeOrders = ordersRef.current;

    if (!current || activeOrders.length === 0 || pushInFlightRef.current) {
      return;
    }

    pushInFlightRef.current = true;
    setPushing(true);

    try {
      const supabase = supabaseRef.current ?? createClient();
      supabaseRef.current = supabase;
      const results = await Promise.all(
        activeOrders.map((order) =>
          pushRiderLocation(supabase, {
            orderId: order.id,
            lat: current.lat,
            lng: current.lng,
            heading: current.heading,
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
          setPushError(
            `GPS is on, but the last update did not reach the server: ${message}`,
          );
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

  const requestFix = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsState("unsupported");
      return;
    }

    setGpsState("starting");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        applyFix(toFix(position));
        void pushLocation();
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setGpsState("denied");
          return;
        }

        setGpsState((current) => (current === "on" ? "on" : "error"));
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 3000 },
    );
  }, [applyFix, pushLocation, toFix]);

  // Watch the rider's position while at least one order is active.
  useEffect(() => {
    if (orders.length === 0) {
      applyFix(null);
      setGpsState("starting");
      setLastPushAt(null);
      setPushError(null);
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsState("unsupported");
      return;
    }

    setGpsState("starting");
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        applyFix(toFix(position));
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
  }, [orders.length, applyFix, toFix]);

  // Push the latest fix to every active order on a fixed cadence.
  useEffect(() => {
    if (orders.length === 0) {
      return;
    }

    void pushLocation();
    const id = window.setInterval(() => void pushLocation(), PUSH_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [orders.length, pushLocation]);

  // Seed a single high-accuracy fix on mount / claim so the customer map shows
  // the rider within a second or two instead of waiting for the watch tick.
  useEffect(() => {
    if (orders.length === 0) {
      return;
    }

    requestFix();
  }, [orders.length, requestFix]);

  const idle = orders.length === 0;
  const live = gpsState === "on" && !idle;
  const needsPermission =
    !idle && (gpsState === "denied" || gpsState === "unsupported");
  const cashRatio =
    cashLimit > 0 ? Math.min(1, Math.max(0, cashHeld / cashLimit)) : 0;

  const stateCopy: Record<GpsState, string> = {
    starting: "Starting GPS…",
    on: "GPS Live",
    denied: "GPS permission denied",
    unsupported: "GPS not supported",
    error: "GPS signal weak",
  };
  const statusLabel = idle
    ? "GPS idle — claim an order to go live"
    : stateCopy[gpsState];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        {needsPermission ? (
          <button
            type="button"
            onClick={requestFix}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1.5 text-xs font-black text-white shadow-sm transition hover:bg-amber-600 active:scale-[0.98]"
          >
            <ShieldAlert size={14} aria-hidden="true" />
            Tap to Enable GPS
          </button>
        ) : (
          <span
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black ring-1 ring-inset ${
              live
                ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                : "bg-slate-100 text-slate-700 ring-slate-200"
            }`}
          >
            {(!idle && gpsState === "starting") || pushing ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Satellite size={14} aria-hidden="true" />
            )}
            {live && (
              <span
                className="zingo-live-pulse text-emerald-500"
                aria-hidden="true"
              />
            )}
            {statusLabel}
          </span>
        )}

        <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 ring-1 ring-inset ring-slate-200">
          <Bike size={14} aria-hidden="true" />
          Active: {formatNumber(orders.length)} / {MAX_ACTIVE_ORDERS}
        </span>

        <span
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black ring-1 ring-inset ${
            cashHeld >= cashLimit
              ? "bg-red-50 text-red-700 ring-red-200"
              : "bg-amber-50 text-amber-800 ring-amber-200"
          }`}
        >
          <Banknote size={14} aria-hidden="true" />
          COD Held: {formatBdt(cashHeld)} / {formatBdt(cashLimit)}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Wallet size={12} aria-hidden="true" />
          {fix
            ? `${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}${accuracyLabel(fix.accuracy)}`
            : idle
              ? "GPS starts automatically when you claim an order."
              : "Waiting for a location fix. Keep GPS on."}
        </span>
        {lastPushAt && (
          <span>
            Synced {lastPushAt.toLocaleTimeString()} · pushes every 4 seconds
          </span>
        )}
        {!lastPushAt && orders.length > 0 && (
          <span>Customer map updates every 4 seconds once a fix is ready.</span>
        )}
      </div>

      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${
            cashHeld >= cashLimit ? "bg-red-500" : "bg-amber-500"
          }`}
          style={{ width: `${cashRatio * 100}%` }}
        />
      </div>

      {needsPermission && (
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {gpsState === "unsupported"
            ? "This browser cannot share GPS. Open the rider app in Chrome or Safari with location enabled."
            : "Allow location access for this site in your browser settings so the customer can see you live."}
        </p>
      )}

      {pushError && (
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {pushError}
        </p>
      )}

      {!idle && gpsState === "error" && !pushError && (
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          GPS signal is weak. Move to an open area; the map will update as soon
          as a fix is available.
        </p>
      )}
    </div>
  );
}
