"use client";

import { useEffect, useRef, useState } from "react";

import { haversineKm } from "@/lib/delivery/geo";

export type RoutePoint = { lat: number; lng: number };

export type OsrmRoute = {
  geometry: [number, number][];
  distanceKm: number;
  etaMin: number;
  source: "osrm" | "fallback";
};

type OsrmResponse = {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: { coordinates?: [number, number][] };
  }[];
};

const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";
const OSRM_TIMEOUT_MS = 3500;
const CACHE_TTL_MS = 15_000;
const MOVE_THRESHOLD_KM = 0.08;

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

function fallbackRoute(from: RoutePoint, to: RoutePoint): OsrmRoute {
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

async function fetchOsrmRoute(
  from: RoutePoint,
  to: RoutePoint,
  signal: AbortSignal,
): Promise<OsrmRoute> {
  const fallback = fallbackRoute(from, to);

  try {
    const url =
      `${OSRM_BASE}/${from.lng},${from.lat};${to.lng},${to.lat}` +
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
  }
}

/**
 * Driving route between two points with a 3.5s timeout, a 15s cache and a
 * movement threshold. Both the customer tracking map and the rider map use
 * this so they show the same road geometry, distance and ETA.
 */
export function useOsrmRoute(
  from: RoutePoint | null,
  to: RoutePoint | null,
): OsrmRoute | null {
  const [route, setRoute] = useState<OsrmRoute | null>(null);
  const cacheRef = useRef<{
    from: RoutePoint;
    to: RoutePoint;
    at: number;
    result: OsrmRoute;
  } | null>(null);
  const inFlightRef = useRef(false);

  const fromLat = from?.lat;
  const fromLng = from?.lng;
  const toLat = to?.lat;
  const toLng = to?.lng;

  useEffect(() => {
    if (
      fromLat === undefined ||
      fromLng === undefined ||
      toLat === undefined ||
      toLng === undefined
    ) {
      setRoute(null);
      return;
    }

    const fromPoint = { lat: fromLat, lng: fromLng };
    const toPoint = { lat: toLat, lng: toLng };

    if (!isPoint(fromPoint) || !isPoint(toPoint)) {
      setRoute(null);
      return;
    }

    const now = Date.now();
    const cache = cacheRef.current;

    if (
      cache &&
      cache.to.lat === toPoint.lat &&
      cache.to.lng === toPoint.lng &&
      haversineKm(
        cache.from.lat,
        cache.from.lng,
        fromPoint.lat,
        fromPoint.lng,
      ) < MOVE_THRESHOLD_KM &&
      now - cache.at < CACHE_TTL_MS
    ) {
      setRoute(cache.result);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(),
      OSRM_TIMEOUT_MS,
    );

    if (inFlightRef.current) {
      window.clearTimeout(timer);
      return;
    }

    inFlightRef.current = true;
    let cancelled = false;

    void fetchOsrmRoute(fromPoint, toPoint, controller.signal)
      .then((result) => {
        if (cancelled) {
          return;
        }

        cacheRef.current = {
          from: fromPoint,
          to: toPoint,
          at: Date.now(),
          result,
        };
        setRoute(result);
      })
      .finally(() => {
        inFlightRef.current = false;
        window.clearTimeout(timer);
      });

    return () => {
      cancelled = true;
    };
  }, [fromLat, fromLng, toLat, toLng]);

  return route;
}
