"use client";

import { useEffect, useRef, useState } from "react";

import { FALLBACK_SPEED_KMH, haversineKm } from "@/lib/delivery/geo";

export type RoutePoint = { lat: number; lng: number };

export type OsrmLeg = {
  distanceKm: number;
  etaMin: number;
};

export type OsrmRoute = {
  geometry: [number, number][];
  distanceKm: number;
  etaMin: number;
  legs: OsrmLeg[];
  source: "osrm" | "fallback";
};

type BaseLeg = {
  distanceKm: number;
  durationSec: number;
};

type BaseRoute = {
  geometry: [number, number][];
  distanceKm: number;
  legs: BaseLeg[];
  source: "osrm" | "fallback";
};

type ServerRoutePayload = {
  source?: string;
  distanceKm?: number;
  durationSec?: number;
  geometry?: unknown;
  legs?: unknown;
};

const ROUTE_ENDPOINT = "/api/geo/route";
const ROUTE_TIMEOUT_MS = 3500;
const CACHE_TTL_MS = 20_000;
const SHARED_CACHE_TTL_MS = 25_000;
const SHARED_CACHE_MAX = 160;
const FAILURE_COOLDOWN_MS = 15_000;
const FALLBACK_RETRY_MS = 15_000;
const MOVE_THRESHOLD_KM = 0.05;
const DESTINATION_THRESHOLD_KM = 0.02;
const MIDDLE_STOP_THRESHOLD_KM = 0.05;

type SharedCacheEntry = {
  route: BaseRoute;
  at: number;
};

const sharedCache = new Map<string, SharedCacheEntry>();
const sharedInFlight = new Map<string, Promise<BaseRoute>>();
let cooldownUntil = 0;

function isPoint(point: RoutePoint | null | undefined): point is RoutePoint {
  return (
    point !== null &&
    point !== undefined &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

function pointKey(points: RoutePoint[]): string {
  return points
    .map((point) => `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`)
    .join(";");
}

function readSharedRoute(key: string): BaseRoute | null {
  const entry = sharedCache.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() - entry.at > SHARED_CACHE_TTL_MS) {
    sharedCache.delete(key);
    return null;
  }
  // Refresh insertion order so the least-recently-used entry is pruned.
  sharedCache.delete(key);
  sharedCache.set(key, entry);
  return entry.route;
}

function writeSharedRoute(key: string, route: BaseRoute): void {
  sharedCache.delete(key);
  sharedCache.set(key, { route, at: Date.now() });

  const now = Date.now();
  if (sharedCache.size > SHARED_CACHE_MAX) {
    for (const [entryKey, entry] of sharedCache) {
      if (now - entry.at > SHARED_CACHE_TTL_MS) {
        sharedCache.delete(entryKey);
      }
    }
  }
  while (sharedCache.size > SHARED_CACHE_MAX) {
    const oldest = sharedCache.keys().next().value;
    if (typeof oldest !== "string") {
      break;
    }
    sharedCache.delete(oldest);
  }
}

export type OsrmRouteOptions = {
  /** Service minutes at each destination point (index 0 = first waypoint
   * after the origin). Added to travel time, matching the SQL sequencer. */
  serviceMinutesByDestination?: number[];
};

function fallbackBaseRoute(points: RoutePoint[]): BaseRoute {
  const legs: BaseLeg[] = [];
  let totalKm = 0;

  for (let index = 1; index < points.length; index += 1) {
    const distanceKm =
      haversineKm(
        points[index - 1].lat,
        points[index - 1].lng,
        points[index].lat,
        points[index].lng,
      ) * 1.35;
    const durationSec =
      distanceKm > 0 ? (distanceKm / FALLBACK_SPEED_KMH) * 3600 : 0;

    totalKm += distanceKm;
    legs.push({ distanceKm, durationSec });
  }

  return {
    geometry: points.map((point) => [point.lat, point.lng]),
    distanceKm: totalKm,
    legs,
    source: "fallback",
  };
}

function applyServiceMinutes(
  base: BaseRoute,
  serviceMinutesByDestination: number[],
): OsrmRoute {
  const legs: OsrmLeg[] = base.legs.map((leg, index) => ({
    distanceKm: leg.distanceKm,
    etaMin:
      Math.max(1, Math.round(leg.durationSec / 60)) +
      (serviceMinutesByDestination[index] ?? 0),
  }));
  const totalMin = legs.reduce((sum, leg) => sum + leg.etaMin, 0);

  return {
    geometry: base.geometry,
    distanceKm: base.distanceKm,
    etaMin: Math.max(1, totalMin),
    legs,
    source: base.source,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseServerRoute(
  value: unknown,
  expectedLegs: number,
): BaseRoute | null {
  if (!isRecord(value)) {
    return null;
  }
  const payload = value as ServerRoutePayload;
  if (payload.source !== "osrm") {
    return null;
  }
  const distanceKm = payload.distanceKm;
  if (
    typeof distanceKm !== "number" ||
    !Number.isFinite(distanceKm) ||
    distanceKm <= 0
  ) {
    return null;
  }

  const rawGeometry = payload.geometry;
  if (!Array.isArray(rawGeometry) || rawGeometry.length < 2) {
    return null;
  }
  const geometry: [number, number][] = [];
  for (const coordinate of rawGeometry) {
    if (!Array.isArray(coordinate) || coordinate.length < 2) {
      return null;
    }
    const lat = coordinate[0];
    const lng = coordinate[1];
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }
    geometry.push([lat, lng]);
  }

  const rawLegs = payload.legs;
  if (!Array.isArray(rawLegs) || rawLegs.length !== expectedLegs) {
    return null;
  }
  const legs: BaseLeg[] = [];
  for (const rawLeg of rawLegs) {
    if (!isRecord(rawLeg)) {
      return null;
    }
    const legDistanceKm = rawLeg.distanceKm;
    const legDurationSec = rawLeg.durationSec;
    if (
      typeof legDistanceKm !== "number" ||
      !Number.isFinite(legDistanceKm) ||
      legDistanceKm < 0 ||
      typeof legDurationSec !== "number" ||
      !Number.isFinite(legDurationSec) ||
      legDurationSec < 0
    ) {
      return null;
    }
    legs.push({ distanceKm: legDistanceKm, durationSec: legDurationSec });
  }

  return {
    geometry,
    distanceKm,
    legs,
    source: "osrm",
  };
}

async function fetchSharedRoute(
  key: string,
  points: RoutePoint[],
): Promise<BaseRoute> {
  const cached = readSharedRoute(key);
  if (cached) {
    return cached;
  }

  if (Date.now() < cooldownUntil) {
    return fallbackBaseRoute(points);
  }

  const existing = sharedInFlight.get(key);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<BaseRoute> => {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(),
      ROUTE_TIMEOUT_MS,
    );

    try {
      const url = new URL(ROUTE_ENDPOINT, window.location.origin);
      url.searchParams.set(
        "points",
        points.map((point) => `${point.lat},${point.lng}`).join(";"),
      );

      const response = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      if (!response.ok) {
        cooldownUntil = Date.now() + FAILURE_COOLDOWN_MS;
        return fallbackBaseRoute(points);
      }

      const parsed = parseServerRoute(
        (await response.json()) as unknown,
        points.length - 1,
      );
      if (!parsed) {
        cooldownUntil = Date.now() + FAILURE_COOLDOWN_MS;
        return fallbackBaseRoute(points);
      }

      writeSharedRoute(key, parsed);
      return parsed;
    } catch {
      cooldownUntil = Date.now() + FAILURE_COOLDOWN_MS;
      return fallbackBaseRoute(points);
    } finally {
      window.clearTimeout(timer);
    }
  })();

  sharedInFlight.set(key, promise);
  void promise.finally(() => {
    if (sharedInFlight.get(key) === promise) {
      sharedInFlight.delete(key);
    }
  });

  return promise;
}

function similarRoute(
  previous: RoutePoint[],
  next: RoutePoint[],
): boolean {
  if (previous.length !== next.length) {
    return false;
  }

  const last = next.length - 1;

  if (
    haversineKm(
      previous[last].lat,
      previous[last].lng,
      next[last].lat,
      next[last].lng,
    ) > DESTINATION_THRESHOLD_KM
  ) {
    return false;
  }

  if (
    haversineKm(previous[0].lat, previous[0].lng, next[0].lat, next[0].lng) >
    MOVE_THRESHOLD_KM
  ) {
    return false;
  }

  for (let index = 1; index < last; index += 1) {
    if (
      haversineKm(
        previous[index].lat,
        previous[index].lng,
        next[index].lat,
        next[index].lng,
      ) > MIDDLE_STOP_THRESHOLD_KM
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Driving route through an ordered list of waypoints. Requests go through the
 * authenticated /api/geo/route proxy, which uses the configured OSRM origin
 * (self-hosted by default when OSRM_BASE_URL is set), caches identical routes,
 * deduplicates concurrent requests and applies the public-demo rate limit.
 * A 3.5s timeout, shared 25s cache, per-hook 20s cache and 50m movement
 * threshold keep both customer tracking and rider maps in sync without
 * hammering the routing service.
 */
export function useOsrmRoute(
  points: (RoutePoint | null)[],
  options?: OsrmRouteOptions,
): OsrmRoute | null {
  const [route, setRoute] = useState<OsrmRoute | null>(null);
  const cacheRef = useRef<{
    points: RoutePoint[];
    serviceKey: string;
    at: number;
    result: OsrmRoute;
  } | null>(null);
  const inFlightRef = useRef(false);
  const pendingKeyRef = useRef<string | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const pointsRef = useRef(points);
  pointsRef.current = points;

  useEffect(
    () => () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    },
    [],
  );

  const serviceMinutesByDestination =
    options?.serviceMinutesByDestination ?? [];
  const serviceKey = serviceMinutesByDestination.join(",");
  const valid = points.filter(isPoint);
  const key = valid
    .map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`)
    .join("|");

  useEffect(() => {
    const current = pointsRef.current.filter(isPoint);

    if (current.length < 2) {
      cacheRef.current = null;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      setRoute(null);
      return;
    }

    const now = Date.now();
    const cache = cacheRef.current;

    if (
      cache &&
      cache.serviceKey === serviceKey &&
      now - cache.at < CACHE_TTL_MS &&
      similarRoute(cache.points, current)
    ) {
      setRoute(cache.result);
      return;
    }

    if (inFlightRef.current) {
      // A newer position arrived mid-request. Remember it so the trailing
      // route loads when the current request finishes instead of staying
      // stale until the next movement threshold is crossed.
      pendingKeyRef.current = key;
      return;
    }

    inFlightRef.current = true;
    let cancelled = false;

    void fetchSharedRoute(pointKey(current), current)
      .then((base) => {
        if (cancelled) {
          return;
        }

        const result = applyServiceMinutes(
          base,
          serviceMinutesByDestination,
        );
        if (result.source === "osrm") {
          if (retryTimerRef.current !== null) {
            window.clearTimeout(retryTimerRef.current);
            retryTimerRef.current = null;
          }
          cacheRef.current = {
            points: current,
            serviceKey,
            at: Date.now(),
            result,
          };
        } else {
          // Do not pin the straight-line fallback in the component cache:
          // retry in the background so the road route replaces it as soon as
          // the routing origin recovers, even if the rider is stationary.
          cacheRef.current = null;
          if (retryTimerRef.current === null) {
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null;
              setRetryNonce((n) => n + 1);
            }, FALLBACK_RETRY_MS);
          }
        }
        setRoute(result);
      })
      .finally(() => {
        inFlightRef.current = false;
        const pending = pendingKeyRef.current;
        pendingKeyRef.current = null;
        if (pending !== null && pending !== key) {
          setRetryNonce((n) => n + 1);
        }
      });

    return () => {
      cancelled = true;
    };
  // serviceKey stands in for the options array so a new array identity with
  // the same values does not refetch.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, serviceKey, retryNonce]);

  return route;
}
