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
import type { RiderMapStop } from "@/components/maps/RiderMiniMapInner";
import { haversineKm, serviceMinutesForKind } from "@/lib/delivery/geo";
import { useGpsTabLeader } from "@/lib/hooks/use-gps-leader";
import { useOsrmRoute } from "@/lib/hooks/use-osrm-route";
import { createClient } from "@/lib/supabase/client";
import { formatNumber } from "@/lib/utils/format";
import type { Json, RiderActiveOrder, RiderTrip } from "@/types/database";

const RiderMiniMapInner = dynamic(
  () => import("@/components/maps/RiderMiniMapInner"),
  {
    ssr: false,
    loading: () => (
      <div className="h-44 w-full animate-pulse rounded-xl border border-line bg-surface-2" />
    ),
  },
);

type GpsState = "starting" | "on" | "denied" | "unsupported" | "error";

type RiderFix = {
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  capturedAt: number;
};

const PUSH_INTERVAL_MS = 5000; // 5 second foreground upload interval
const MIN_MOVEMENT_METERS = 5; // Suppress redundant stationary fixes
const STATIONARY_HEARTBEAT_MS = 30000; // Still prove liveness while stationary
const MAX_ACCURACY_METERS = 100; // Preferred maximum GPS accuracy
const FALLBACK_ACCURACY_METERS = 250; // Used sparingly if no good fix is available
const POOR_ACCURACY_GRACE_MS = 30000; // Wait this long before using a fallback fix
const RETRY_BACKOFF = [2000, 5000, 10000, 20000, 30000] as const;

const TRACKING_STATUSES = [
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
] as const;

function isRecord(
  value: Json | undefined,
): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberField(
  record: { [key: string]: Json | undefined },
  key: string,
): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function createSessionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  const randomHex = (length: number) =>
    Array.from(crypto.getRandomValues(new Uint8Array(length)))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

  return `${randomHex(4)}-${randomHex(2)}-4${randomHex(1).slice(1)}-${randomHex(2)}-${randomHex(6)}`;
}

// Local fallback so this client component never pulls Leaflet in statically.
const CHITTAGONG_FALLBACK: MapPoint = { lat: 22.3569, lng: 91.7832 };

function directionsHref(
  origin: MapPoint | null,
  stops: RiderMapStop[],
): string {
  const last = stops[stops.length - 1];
  const destination = last
    ? `${last.point.lat},${last.point.lng}`
    : encodeURIComponent("Chittagong");
  const waypoints = stops
    .slice(0, -1)
    .slice(0, 9)
    .map((stop) => `${stop.point.lat},${stop.point.lng}`)
    .join("|");

  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${destination}${
    origin ? `&origin=${origin.lat},${origin.lng}` : ""
  }${waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ""}`;
}

export default function RiderLiveGps({
  orders,
  compact = false,
  activeTrip = null,
}: {
  orders: RiderActiveOrder[];
  /** Dispatch home: collapse to a one-line healthy status until expanded. */
  compact?: boolean;
  /** Claimed trip: the map follows its sequenced stops instead of orders. */
  activeTrip?: RiderTrip | null;
}) {
  const [expanded, setExpanded] = useState(!compact);
  const [fix, setFix] = useState<RiderFix | null>(null);
  const [gpsState, setGpsState] = useState<GpsState>("starting");
  const [lastPushAt, setLastPushAt] = useState<Date | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);
  const isGpsLeader = useGpsTabLeader();

  const hasActiveOrders = orders.length > 0;
  const hasEligibleOrders = orders.some((order) =>
    TRACKING_STATUSES.some((status) => status === order.status),
  );

  const fixRef = useRef<RiderFix | null>(null);
  const lastFixCapturedAtRef = useRef(0);
  const ordersRef = useRef<RiderActiveOrder[]>(orders);
  const pushInFlightRef = useRef(false);
  const lastAttemptAtRef = useRef(0);
  const lastSuccessAtRef = useRef(0);
  const lastSentFixRef = useRef<RiderFix | null>(null);
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  const sequenceRef = useRef(0);
  const sessionIdRef = useRef<string | null>(null);
  const retryAttemptRef = useRef(0);
  const retryTimeoutRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const pushLocationRef = useRef<(force?: boolean) => Promise<void>>(
    async () => undefined,
  );
  const isGpsLeaderRef = useRef(isGpsLeader);

  useEffect(() => {
    isGpsLeaderRef.current = isGpsLeader;
  }, [isGpsLeader]);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(
    () => () => {
      if (retryTimeoutRef.current !== null) {
        window.clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
    },
    [],
  );

  const getSessionId = useCallback((): string => {
    if (sessionIdRef.current === null) {
      sessionIdRef.current = createSessionId();
    }
    return sessionIdRef.current;
  }, []);

  const scheduleRetry = useCallback((delayMs: number, message: string) => {
    if (retryTimeoutRef.current !== null) {
      window.clearTimeout(retryTimeoutRef.current);
    }

    retryAttemptRef.current += 1;
    setPushError(message);
    retryTimeoutRef.current = window.setTimeout(() => {
      retryTimeoutRef.current = null;
      void pushLocationRef.current(true);
    }, delayMs);
  }, []);

  const pushLocation = useCallback(
    async (force = false) => {
      const current = fixRef.current;
      const eligibleOrders = ordersRef.current.filter((order) =>
        TRACKING_STATUSES.some((status) => status === order.status),
      );

      if (!current || eligibleOrders.length === 0 || pushInFlightRef.current) {
        return;
      }

      // Single-publisher rule: only the leader tab uploads GPS. Other tabs
      // keep their local watch for the rider's own map but stay silent.
      if (!isGpsLeaderRef.current) {
        return;
      }

      const now = Date.now();
      const lastSuccessAt = lastSuccessAtRef.current;

      // The preferred accuracy threshold is 100m. A moderately poor fix is
      // used only as a liveness fallback when no acceptable fix has been
      // acknowledged for a while, so a temporary accurate signal is never
      // replaced by a worse fix and a genuinely poor patch never goes silent
      // forever.
      const hasPreferredAccuracy =
        current.accuracy === null || current.accuracy <= MAX_ACCURACY_METERS;
      const hasFallbackAccuracy =
        current.accuracy !== null &&
        current.accuracy <= FALLBACK_ACCURACY_METERS &&
        (lastSuccessAt === 0 || now - lastSuccessAt >= POOR_ACCURACY_GRACE_MS);

      if (!hasPreferredAccuracy && !hasFallbackAccuracy) {
        return;
      }

      if (lastSentFixRef.current) {
        const movedKm = haversineKm(
          current.lat,
          current.lng,
          lastSentFixRef.current.lat,
          lastSentFixRef.current.lng,
        );
        const stationaryHeartbeatDue =
          lastSuccessAt === 0 ||
          now - lastSuccessAt >= STATIONARY_HEARTBEAT_MS;

        if (movedKm * 1000 < MIN_MOVEMENT_METERS && !stationaryHeartbeatDue) {
          return;
        }
      }

      if (
        !force &&
        lastAttemptAtRef.current > 0 &&
        now - lastAttemptAtRef.current < PUSH_INTERVAL_MS
      ) {
        return;
      }

      const sequenceNumber = sequenceRef.current + 1;

      const scheduleFailure = (message: string) => {
        if (retryAttemptRef.current < RETRY_BACKOFF.length) {
          const delay = RETRY_BACKOFF[retryAttemptRef.current];
          scheduleRetry(
            delay,
            `${message} Retrying in ${Math.ceil(delay / 1000)}s…`,
          );
        } else {
          retryAttemptRef.current = 0;
          setPushError(message);
        }
      };

      pushInFlightRef.current = true;
      lastAttemptAtRef.current = now;
      setPushing(true);

      try {
        const supabase = supabaseRef.current ?? createClient();
        supabaseRef.current = supabase;

        // One order-independent heartbeat serves every eligible delivery.
        // Identity, assignment and eligibility are all enforced by the RPC
        // from auth.uid(); the client never supplies a rider identity.
        const result = await supabase.rpc("update_rider_location", {
          p_lat: current.lat,
          p_lng: current.lng,
          p_accuracy_meters: current.accuracy,
          p_heading_degrees: current.heading,
          p_speed_mps: current.speed,
          p_session_id: getSessionId(),
          p_sequence_number: sequenceNumber,
          p_captured_at: new Date(current.capturedAt).toISOString(),
        });

        if (result.error) {
          const message = result.error.message ?? "";
          const isAuthError =
            /authentication required|session|jwt|unauthorized/i.test(message);
          const isAssignmentError =
            /no active delivery|not assigned|no longer active/i.test(message);

          if (isAssignmentError) {
            retryAttemptRef.current = 0;
            setPushError(
              "Live sharing paused because no active delivery is assigned. It resumes when a delivery becomes active.",
            );
            return;
          }

          if (isAuthError && retryAttemptRef.current === 0) {
            const refreshed = await supabase.auth.refreshSession();
            if (!refreshed.error) {
              scheduleRetry(0, "Session refreshed — resending GPS…");
              return;
            }
          }

          scheduleFailure(
            isAuthError
              ? "Your session needs attention. Log in again if GPS stays paused."
              : "GPS is on, but the last update did not reach the server.",
          );
          return;
        }

        const payload = isRecord(result.data) ? result.data : null;
        const responseSequence = payload
          ? numberField(payload, "sequence_number")
          : null;

        if (payload?.accepted === false) {
          if (responseSequence !== null) {
            sequenceRef.current = Math.max(
              sequenceRef.current,
              responseSequence,
            );
          }

          // The database already holds this sequence (or a newer one from
          // the same session). Resynchronise quietly; the next heartbeat
          // uses the stored sequence as its base.
          if (
            payload.reason === "stale_sequence" ||
            payload.reason === "stale_capture"
          ) {
            setPushError(null);
            return;
          }

          scheduleFailure("The server did not accept the last GPS fix.");
          return;
        }

        sequenceRef.current =
          responseSequence !== null
            ? Math.max(sequenceRef.current, responseSequence)
            : sequenceNumber;
        lastSentFixRef.current = current;
        lastSuccessAtRef.current = Date.now();
        retryAttemptRef.current = 0;
        setPushError(null);
        setLastPushAt(new Date());
      } catch {
        scheduleFailure("Connection lost while sending GPS.");
      } finally {
        pushInFlightRef.current = false;
        setPushing(false);
      }
    },
    [getSessionId, scheduleRetry],
  );

  pushLocationRef.current = pushLocation;

  // Wake lock management for Android devices
  const requestWakeLock = useCallback(async () => {
    if (!("wakeLock" in navigator)) return;

    try {
      const lock = await navigator.wakeLock.request("screen");
      wakeLockRef.current = lock;

      lock.addEventListener("release", () => {
        wakeLockRef.current = null;
      });
    } catch {
      // WakeLock not supported or denied - ignore
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      await wakeLockRef.current.release();
      wakeLockRef.current = null;
    }
  }, []);

  // Watch the rider's position while at least one order is active.
  useEffect(() => {
    if (!hasActiveOrders) {
      setFix(null);
      fixRef.current = null;
      lastFixCapturedAtRef.current = 0;
      setGpsState("starting");
      void releaseWakeLock();
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation ||
      (typeof window !== "undefined" && !window.isSecureContext)
    ) {
      setGpsState("unsupported");
      return;
    }

    // Request wake lock for Android devices while tracking active orders.
    // Browsers silently ignore this when unsupported; foreground use is
    // still required for reliable browser GPS. Only the leader tab holds
    // the wake lock and publishes.
    if (isGpsLeader) {
      void requestWakeLock();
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
          heading:
            position.coords.heading !== null &&
            Number.isFinite(position.coords.heading)
              ? position.coords.heading
              : null,
          speed:
            position.coords.speed !== null &&
            Number.isFinite(position.coords.speed)
              ? position.coords.speed
              : null,
          capturedAt: Number.isFinite(position.timestamp)
            ? position.timestamp
            : Date.now(),
        };

        if (
          !Number.isFinite(next.lat) ||
          !Number.isFinite(next.lng) ||
          next.lat < -90 ||
          next.lat > 90 ||
          next.lng < -180 ||
          next.lng > 180
        ) {
          return;
        }

        // Ignore an older cached callback that arrived after a newer fix.
        if (next.capturedAt < lastFixCapturedAtRef.current) {
          return;
        }
        lastFixCapturedAtRef.current = next.capturedAt;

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

    return () => {
      navigator.geolocation.clearWatch(watchId);
      void releaseWakeLock();
    };
  }, [hasActiveOrders, isGpsLeader, requestWakeLock, releaseWakeLock]);

  // Android browsers may throttle work in the background. When the rider
  // returns to the foreground, reacquire the wake lock and resend promptly.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible" || !hasActiveOrders) {
        return;
      }

      if (isGpsLeader) {
        void requestWakeLock();
      }
      if (hasEligibleOrders && fixRef.current) {
        void pushLocation(true);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [
    hasActiveOrders,
    hasEligibleOrders,
    isGpsLeader,
    pushLocation,
    requestWakeLock,
  ]);

  // One fixed-cadence heartbeat for all eligible deliveries.
  useEffect(() => {
    if (!hasEligibleOrders) {
      return;
    }

    void pushLocation();
    const id = window.setInterval(
      () => void pushLocation(),
      PUSH_INTERVAL_MS,
    );
    return () => {
      window.clearInterval(id);
      if (retryTimeoutRef.current !== null) {
        window.clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
      retryAttemptRef.current = 0;
    };
  }, [hasEligibleOrders, pushLocation]);

  // Share the first fix immediately instead of waiting for the next tick.
  useEffect(() => {
    if (fix && hasEligibleOrders) {
      void pushLocation();
    }
  }, [fix, hasEligibleOrders, pushLocation]);

  const eligibleOrders = useMemo(
    () =>
      orders.filter((order) =>
        TRACKING_STATUSES.some((status) => status === order.status),
      ),
    [orders],
  );

  const riderPoint: MapPoint | null = fix ? { lat: fix.lat, lng: fix.lng } : null;

  type UnifiedCandidate = RiderMapStop & { orderIds: string[] };

  // One stop list for every kind of active work: a claimed trip uses its
  // sequenced delivery_stops verbatim; legacy singles merge every active
  // order's remaining pickups (deduped by physical stop) and deliveries.
  // Completed pickups never enter the route.
  const unified = useMemo(() => {
    if (activeTrip) {
      const remaining = activeTrip.stops
        .filter(
          (stop) => stop.status === "pending" || stop.status === "arrived",
        )
        .sort(
          (a, b) =>
            (a.sequence > 0 ? a.sequence : 999) -
            (b.sequence > 0 ? b.sequence : 999),
        );
      const candidates: UnifiedCandidate[] = [];
      let missingPinCount = 0;

      for (const stop of remaining) {
        if (stop.lat === null || stop.lng === null) {
          missingPinCount += 1;
          continue;
        }
        candidates.push({
          key: stop.id,
          label: stop.label,
          kind:
            stop.kind === "delivery"
              ? "delivery"
              : stop.stop_key === "hub"
                ? "hub"
                : "supplier",
          completed: false,
          point: { lat: stop.lat, lng: stop.lng },
          orderIds: stop.orders.map((order) => order.order_id),
        });
      }

      return { candidates, preserveOrder: true, missingPinCount };
    }

    const byKey = new Map<string, UnifiedCandidate>();
    let missingPinCount = 0;
    const addCandidate = (candidate: UnifiedCandidate) => {
      const existing = byKey.get(candidate.key);
      if (!existing) {
        byKey.set(candidate.key, candidate);
        return;
      }
      for (const orderId of candidate.orderIds) {
        if (!existing.orderIds.includes(orderId)) {
          existing.orderIds.push(orderId);
        }
      }
    };

    for (const order of orders) {
      for (const stop of order.pickup_stops) {
        if (stop.completed) {
          continue;
        }
        if (stop.lat === null || stop.lng === null) {
          missingPinCount += 1;
          continue;
        }
        addCandidate({
          key: `pickup-${stop.kind}-${stop.label}-${stop.lat.toFixed(5)}-${stop.lng.toFixed(5)}`,
          label: stop.kind === "hub" ? "Zingo hub" : stop.label,
          kind: stop.kind,
          completed: false,
          point: { lat: stop.lat, lng: stop.lng },
          orderIds: [order.id],
        });
      }

      if (order.status === "out_for_delivery") {
        if (order.delivery_lat !== null && order.delivery_lng !== null) {
          addCandidate({
            key: `delivery-${order.id}`,
            label: `${order.order_number} · ${order.customer_name}`,
            kind: "delivery",
            completed: false,
            point: { lat: order.delivery_lat, lng: order.delivery_lng },
            orderIds: [order.id],
          });
        } else {
          missingPinCount += 1;
        }
      }
    }

    return {
      candidates: [...byKey.values()],
      preserveOrder: false,
      missingPinCount,
    };
  }, [activeTrip, orders]);

  const stopsKey =
    unified.candidates
      .map(
        (stop) =>
          `${stop.key}:${stop.orderIds.join(",")}:${stop.point.lat.toFixed(5)}:${stop.point.lng.toFixed(5)}`,
      )
      .join("|") + (unified.preserveOrder ? "|trip" : "|singles");

  const unifiedRef = useRef(unified);
  unifiedRef.current = unified;
  const riderPointRef = useRef<MapPoint | null>(riderPoint);
  riderPointRef.current = riderPoint;

  const orderedStops = useMemo<RiderMapStop[]>(() => {
    const source = unifiedRef.current;
    const strip = (
      candidate: UnifiedCandidate,
      index: number,
    ): RiderMapStop => ({
      key: candidate.key,
      label: candidate.label,
      kind: candidate.kind,
      completed: candidate.completed,
      isNext: index === 0,
      point: candidate.point,
    });

    if (source.preserveOrder || source.candidates.length === 0) {
      return source.candidates.map(strip);
    }

    // Legacy singles: nearest-neighbour over remaining stops, but a
    // delivery is only eligible once its order's remaining pickups are
    // placed. The anchor is the rider position when the stop set changed,
    // so the order stays stable while riding.
    const remaining = [...source.candidates];
    const ordered: UnifiedCandidate[] = [];
    let cursor: MapPoint =
      riderPointRef.current ?? remaining[0]?.point ?? CHITTAGONG_FALLBACK;

    while (remaining.length > 0) {
      const eligible = remaining.filter(
        (candidate) =>
          candidate.kind !== "delivery" ||
          !remaining.some(
            (pickup) =>
              pickup.kind !== "delivery" &&
              pickup.orderIds.includes(candidate.orderIds[0] ?? ""),
          ),
      );
      const pool = eligible.length > 0 ? eligible : remaining;

      let best = pool[0];
      let bestKm = Number.POSITIVE_INFINITY;
      for (const candidate of pool) {
        const km = haversineKm(
          cursor.lat,
          cursor.lng,
          candidate.point.lat,
          candidate.point.lng,
        );
        if (km < bestKm) {
          bestKm = km;
          best = candidate;
        }
      }

      remaining.splice(remaining.indexOf(best), 1);
      ordered.push(best);
      cursor = best.point;
    }

    return ordered.map(strip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsKey]);

  const routePoints = useMemo(
    () => [riderPoint, ...orderedStops.map((stop) => stop.point)],
    [riderPoint, orderedStops],
  );
  const route = useOsrmRoute(routePoints, {
    serviceMinutesByDestination: orderedStops.map((stop) =>
      serviceMinutesForKind(stop.kind === "delivery" ? "delivery" : "pickup"),
    ),
  });

  const legRows = useMemo(() => {
    if (!route) {
      return [];
    }

    return orderedStops.flatMap((stop, index) => {
      const leg = route.legs[index];
      return leg ? [{ key: `${index}-${stop.label}`, label: stop.label, leg }] : [];
    });
  }, [route, orderedStops]);

  const missingPinCount = unified.missingPinCount;

  if (orders.length === 0 && !activeTrip) {
    return null;
  }

  const stateCopy: Record<GpsState, string> = {
    starting: "Starting GPS…",
    on: "LIVE GPS ON",
    denied: "GPS permission denied",
    unsupported: "GPS not supported",
    error: "GPS signal weak",
  };

  if (compact && !expanded && gpsState === "on" && !pushError) {
    return (
      <div className="mb-3 flex items-center gap-2 rounded-3xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 shadow-sm dark:border-emerald-900 dark:bg-emerald-950/40">
        <Satellite size={15} className="shrink-0 text-emerald-700" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-[11px] font-bold text-emerald-900">
          <span className="zingo-live-pulse mr-1.5 text-emerald-500" aria-hidden="true" />
          LIVE GPS ON
          {lastPushAt ? ` · Server OK ${lastPushAt.toLocaleTimeString()}` : ""}
          {` · ${eligibleOrders.length} tracked`}
        </p>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-surface px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 ring-1 ring-inset ring-emerald-300 transition hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
        >
          <MapPin size={12} aria-hidden="true" />
          Map &amp; route
        </button>
      </div>
    );
  }

  return (
    <div className="mb-3 rounded-3xl border border-line bg-surface p-3.5 shadow-soft sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full ${
              gpsState === "on"
                ? "bg-emerald-600 text-white"
                : "bg-surface text-emerald-700 ring-1 ring-inset ring-emerald-300"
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
            <p className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              {gpsState === "on" && (
                <span
                  className="zingo-live-pulse text-emerald-500"
                  aria-hidden="true"
                />
              )}
              {stateCopy[gpsState]}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {fix
                ? `${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}${
                    fix.accuracy !== null
                      ? ` · ±${Math.round(fix.accuracy)}m`
                      : ""
                  } · Fix ${new Date(fix.capturedAt).toLocaleTimeString()}`
                : "Waiting for a location fix. Keep GPS on."}
              {lastPushAt
                ? ` · Server OK ${lastPushAt.toLocaleTimeString()}`
                : ""}
            </p>
          </div>
        </div>

        <span className="flex items-center gap-1.5">
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900">
            {eligibleOrders.length} tracked
          </span>
          {compact && (
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200 transition hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900 dark:hover:bg-emerald-900/50"
            >
              Hide
            </button>
          )}
        </span>
      </div>

      {gpsState === "denied" && (
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
          Allow location access for this site in your browser settings so the
          customer can see you live.
        </p>
      )}

      {gpsState === "unsupported" && (
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
          GPS needs a secure HTTPS page in a browser that supports location.
          Open Zingo over HTTPS and allow location, then reopen this delivery.
        </p>
      )}

      {pushError && (
        <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
          {pushError}
        </p>
      )}

      <p className="mt-2 text-[11px] font-medium text-subtle">
        Keep Zingo open in the foreground — Android may pause browser GPS in
        the background. Returning here resumes live sharing automatically.
      </p>

      {riderPoint && orderedStops.length > 0 && (
        <div className="mt-3">
          <RiderMiniMapInner
            rider={riderPoint}
            customer={null}
            stops={orderedStops}
            route={route?.geometry ?? null}
            routeFallback={route?.source === "fallback"}
            tall={!compact}
          />

          {route && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-content px-2.5 py-1 text-[11px] font-bold text-canvas">
                <Clock3 size={11} aria-hidden="true" />
                {route.etaMin} min
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-surface px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:border-emerald-900">
                <Route size={11} aria-hidden="true" />
                {formatNumber(route.distanceKm)} km
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                  route.source === "osrm"
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900"
                    : "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900"
                }`}
              >
                {route.source === "osrm" ? "OSRM route" : "Approx route"}
              </span>
            </div>
          )}

          {legRows.length > 0 && (
            <ol className="mt-2 space-y-1.5 rounded-2xl border border-line bg-surface-2/60 px-3 py-2.5">
              {legRows.map((row, index) => (
                <li
                  key={row.key}
                  className="flex items-center gap-2 text-[11px]"
                >
                  <span
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
                      index === legRows.length - 1
                        ? "bg-emerald-600 text-white"
                        : "bg-content text-canvas"
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-muted">
                    {row.label}
                  </span>
                  <span className="shrink-0 font-bold text-content">
                    {row.leg.etaMin} min
                  </span>
                  <span className="shrink-0 text-muted">
                    {formatNumber(row.leg.distanceKm)} km
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {missingPinCount > 0 && (
        <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
          {missingPinCount} remaining stop{missingPinCount === 1 ? "" : "s"} have
          no map pin and are skipped in the route. Ask an admin to pin the
          location.
        </p>
      )}

      {riderPoint && orderedStops.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <a
            href={directionsHref(riderPoint, orderedStops)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-content px-3 py-2 text-xs font-bold text-canvas shadow-sm hover:bg-content/90"
          >
            <Navigation size={14} aria-hidden="true" />
            {activeTrip
              ? "Navigate trip route in order"
              : "Navigate remaining route in order"}
          </a>
          {(activeTrip?.zone_name ?? orders[0]?.zone_name) && (
            <span className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-300 bg-surface px-3 py-2 text-xs font-bold text-emerald-800 dark:border-emerald-900">
              <MapPin size={14} aria-hidden="true" />
              {activeTrip?.zone_name ?? orders[0]?.zone_name}
            </span>
          )}
        </div>
      )}

      {orderedStops.length === 0 && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-muted">
          <Bike size={13} aria-hidden="true" />
          GPS is streaming to the customer map for your active deliveries.
        </p>
      )}
    </div>
  );
}
