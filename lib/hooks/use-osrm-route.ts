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

type OsrmResponse = {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: { coordinates?: [number, number][] };
    legs?: { distance?: number; duration?: number }[];
  }[];
};

const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";
const OSRM_TIMEOUT_MS = 3500;
const CACHE_TTL_MS = 20_000;
const MOVE_THRESHOLD_KM = 0.05;
const DESTINATION_THRESHOLD_KM = 0.02;
const MIDDLE_STOP_THRESHOLD_KM = 0.05;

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

export type OsrmRouteOptions = {
  /** Service minutes at each destination point (index 0 = first waypoint
   * after the origin). Added to travel time, matching the SQL sequencer. */
  serviceMinutesByDestination?: number[];
};

function fallbackRoute(
  points: RoutePoint[],
  serviceMinutesByDestination: number[],
): OsrmRoute {
  const legs: OsrmLeg[] = [];
  let totalKm = 0;
  let totalMin = 0;

  for (let index = 1; index < points.length; index += 1) {
    const distanceKm =
      haversineKm(
        points[index - 1].lat,
        points[index - 1].lng,
        points[index].lat,
        points[index].lng,
      ) * 1.35;
    const serviceMin = serviceMinutesByDestination[index - 1] ?? 0;
    const legMin = Math.max(
      1,
      Math.round((distanceKm / FALLBACK_SPEED_KMH) * 60) + serviceMin,
    );

    totalKm += distanceKm;
    totalMin += legMin;
    legs.push({ distanceKm, etaMin: legMin });
  }

  return {
    geometry: points.map((point) => [point.lat, point.lng]),
    distanceKm: totalKm,
    etaMin: Math.max(1, totalMin),
    legs,
    source: "fallback",
  };
}

async function fetchOsrmRoute(
  points: RoutePoint[],
  signal: AbortSignal,
  serviceMinutesByDestination: number[],
): Promise<OsrmRoute> {
  const fallback = fallbackRoute(points, serviceMinutesByDestination);

  try {
    const path = points.map((point) => `${point.lng},${point.lat}`).join(";");
    const url =
      `${OSRM_BASE}/${path}` +
      "?overview=full&geometries=geojson&alternatives=false&steps=false";

    const response = await fetch(url, {
      signal,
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

    const legs: OsrmLeg[] = points.slice(1).map((_, index) => {
      const leg = route?.legs?.[index];
      const fallbackLeg = fallback.legs[index];
      const serviceMin = serviceMinutesByDestination[index] ?? 0;

      return {
        distanceKm:
          typeof leg?.distance === "number" && leg.distance >= 0
            ? leg.distance / 1000
            : fallbackLeg.distanceKm,
        etaMin:
          typeof leg?.duration === "number" && leg.duration >= 0
            ? Math.max(1, Math.round(leg.duration / 60)) + serviceMin
            : fallbackLeg.etaMin,
      };
    });

    const distanceKm =
      typeof route?.distance === "number" && route.distance > 0
        ? route.distance / 1000
        : fallback.distanceKm;
    // Total ETA is the sum of leg ETAs (each leg already includes its
    // destination's service minutes) so rider/customer/admin cannot show
    // a total that disagrees with the leg breakdown.
    const etaMin =
      legs.length > 0
        ? legs.reduce((sum, leg) => sum + leg.etaMin, 0)
        : fallback.etaMin;

    return {
      geometry,
      distanceKm,
      etaMin: Math.max(1, Math.round(etaMin)),
      legs,
      source: "osrm",
    };
  } catch {
    return fallback;
  }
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
 * Driving route through an ordered list of waypoints with a 3.5s timeout, a
 * 20s cache and a 50m movement threshold. Both the customer tracking map (two
 * points) and the rider map (rider -> pickup stops -> customer) use this so
 * they show the same road geometry, distance and per-leg ETA.
 */
export function useOsrmRoute(
  points: (RoutePoint | null)[],
  options?: OsrmRouteOptions,
): OsrmRoute | null {
  const [route, setRoute] = useState<OsrmRoute | null>(null);
  const cacheRef = useRef<{
    points: RoutePoint[];
    at: number;
    result: OsrmRoute;
  } | null>(null);
  const inFlightRef = useRef(false);
  const pendingKeyRef = useRef<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const pointsRef = useRef(points);
  pointsRef.current = points;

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
      setRoute(null);
      return;
    }

    const now = Date.now();
    const cache = cacheRef.current;

    if (
      cache &&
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

    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(),
      OSRM_TIMEOUT_MS,
    );

    inFlightRef.current = true;
    let cancelled = false;

    void fetchOsrmRoute(current, controller.signal, serviceMinutesByDestination)
      .then((result) => {
        if (cancelled) {
          return;
        }

        cacheRef.current = {
          points: current,
          at: Date.now(),
          result,
        };
        setRoute(result);
      })
      .finally(() => {
        inFlightRef.current = false;
        window.clearTimeout(timer);
        if (
          pendingKeyRef.current !== null &&
          pendingKeyRef.current !== key
        ) {
          pendingKeyRef.current = null;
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
