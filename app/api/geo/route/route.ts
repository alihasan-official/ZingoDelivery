import { NextResponse, type NextRequest } from "next/server";

import {
  GEO_USER_AGENT,
  TtlLruCache,
  UpstreamGate,
  getOsrmOrigin,
  singleFlight,
} from "@/lib/geo/upstream";
import type { GeoPoint } from "@/lib/geo/chittagong";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteLeg = { distanceKm: number; durationSec: number };

type RoutePayload = {
  source: "osrm";
  distanceKm: number;
  durationSec: number;
  /** Leaflet order: [lat, lng]. */
  geometry: [number, number][];
  legs: RouteLeg[];
};

const MAX_POINTS = 12;
const UPSTREAM_TIMEOUT_MS = 3500;
const ROUTE_CACHE_TTL_MS = 25_000;
// The public OSRM demo is a shared community service. Self-hosted OSRM
// (OSRM_BASE_URL) skips this throttle entirely.
const PUBLIC_OSRM_MIN_INTERVAL_MS = 1100;
const PUBLIC_OSRM_COOLDOWN_MS = 15_000;

const routeCache = new TtlLruCache<RoutePayload>(300, ROUTE_CACHE_TTL_MS);
const routeInFlight = new Map<string, Promise<RoutePayload | null>>();
const publicOsrmGate = new UpstreamGate(PUBLIC_OSRM_MIN_INTERVAL_MS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePoints(raw: string | null): GeoPoint[] | null {
  if (!raw) {
    return null;
  }
  const parts = raw.split(";");
  if (parts.length < 2 || parts.length > MAX_POINTS) {
    return null;
  }
  const points: GeoPoint[] = [];
  for (const part of parts) {
    const pair = part.split(",");
    if (pair.length !== 2) {
      return null;
    }
    const lat = Number(pair[0]);
    const lng = Number(pair[1]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }
    points.push({ lat, lng });
  }
  return points;
}

function parseUpstreamRoute(
  value: unknown,
  expectedLegs: number,
): RoutePayload | null {
  if (!isRecord(value) || value.code !== "Ok" || !Array.isArray(value.routes)) {
    return null;
  }
  const route = value.routes[0];
  if (!isRecord(route)) {
    return null;
  }
  const distanceM = route.distance;
  const durationSec = route.duration;
  if (
    typeof distanceM !== "number" ||
    !Number.isFinite(distanceM) ||
    distanceM <= 0 ||
    typeof durationSec !== "number" ||
    !Number.isFinite(durationSec) ||
    durationSec < 0
  ) {
    return null;
  }

  const geometry = route.geometry;
  const coordinates =
    isRecord(geometry) && Array.isArray(geometry.coordinates)
      ? geometry.coordinates
      : null;
  if (!coordinates || coordinates.length < 2) {
    return null;
  }

  const parsedGeometry: [number, number][] = [];
  for (const coordinate of coordinates) {
    if (!Array.isArray(coordinate) || coordinate.length < 2) {
      return null;
    }
    const lng = coordinate[0];
    const lat = coordinate[1];
    if (
      typeof lng !== "number" ||
      typeof lat !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }
    parsedGeometry.push([lat, lng]);
  }

  const rawLegs = route.legs;
  if (!Array.isArray(rawLegs) || rawLegs.length !== expectedLegs) {
    return null;
  }
  const legs: RouteLeg[] = [];
  for (const rawLeg of rawLegs) {
    if (!isRecord(rawLeg)) {
      return null;
    }
    const legDistance = rawLeg.distance;
    const legDuration = rawLeg.duration;
    if (
      typeof legDistance !== "number" ||
      !Number.isFinite(legDistance) ||
      legDistance < 0 ||
      typeof legDuration !== "number" ||
      !Number.isFinite(legDuration) ||
      legDuration < 0
    ) {
      return null;
    }
    legs.push({ distanceKm: legDistance / 1000, durationSec: legDuration });
  }

  return {
    source: "osrm",
    distanceKm: distanceM / 1000,
    durationSec,
    geometry: parsedGeometry,
    legs,
  };
}

async function fetchUpstreamRoute(
  points: GeoPoint[],
  origin: string,
  isPublicDemo: boolean,
): Promise<RoutePayload | null> {
  const gate = isPublicDemo ? publicOsrmGate : null;
  if (gate?.isCoolingDown()) {
    return null;
  }
  if (gate) {
    const turn = await gate.waitTurn();
    if (!turn) {
      return null;
    }
  }

  const coordinates = points
    .map((point) => `${point.lng.toFixed(6)},${point.lat.toFixed(6)}`)
    .join(";");
  const url =
    `${origin}/route/v1/driving/${coordinates}` +
    "?overview=full&geometries=geojson&alternatives=false&steps=false";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": GEO_USER_AGENT,
      },
      cache: "no-store",
    });
    if (!response.ok) {
      gate?.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
      return null;
    }
    const data: unknown = await response.json();
    const parsed = parseUpstreamRoute(data, points.length - 1);
    if (!parsed) {
      gate?.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
    }
    return parsed;
  } catch {
    gate?.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  }

  const points = parsePoints(request.nextUrl.searchParams.get("points"));
  if (!points) {
    return NextResponse.json({ code: "invalid_points" }, { status: 400 });
  }

  const key = points
    .map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`)
    .join(";");
  const cached = routeCache.get(key);
  if (cached) {
    return NextResponse.json(cached, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const { origin, isPublicDemo } = getOsrmOrigin();
  const payload = await singleFlight(routeInFlight, key, () =>
    fetchUpstreamRoute(points, origin, isPublicDemo),
  );

  if (!payload) {
    return NextResponse.json(
      { code: "osrm_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  routeCache.set(key, payload);
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}
