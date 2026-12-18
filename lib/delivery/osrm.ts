import { haversineRoadKm, ROAD_FACTOR } from "@/lib/delivery/geo";
import {
  GEO_USER_AGENT,
  TtlLruCache,
  UpstreamGate,
  getOsrmOrigin,
  singleFlight,
} from "@/lib/geo/upstream";

export type DistanceMethod = "osrm" | "haversine";

export type DeliveryDistance = {
  distanceKm: number;
  method: DistanceMethod;
};

export type OsrmMatrix = {
  /** Seconds between every pair of points; index 0 is the start point. */
  durationsSec: number[][];
  /** Metres between every pair of points; index 0 is the start point. */
  distancesM: number[][];
};

const OSRM_TIMEOUT_MS = 3500;
// Shared public demo instances stay behind a small throttle/cooldown. Setting
// OSRM_BASE_URL to a self-hosted origin bypasses both.
const PUBLIC_OSRM_MIN_INTERVAL_MS = 500;
const PUBLIC_OSRM_COOLDOWN_MS = 15_000;
const DISTANCE_CACHE_TTL_MS = 10 * 60_000;
const MATRIX_CACHE_TTL_MS = 60_000;

const publicOsrmGate = new UpstreamGate(PUBLIC_OSRM_MIN_INTERVAL_MS);
const distanceCache = new TtlLruCache<DeliveryDistance>(
  500,
  DISTANCE_CACHE_TTL_MS,
);
const distanceInFlight = new Map<string, Promise<DeliveryDistance>>();
const matrixCache = new TtlLruCache<OsrmMatrix>(100, MATRIX_CACHE_TTL_MS);
const matrixInFlight = new Map<string, Promise<OsrmMatrix | null>>();

type OsrmResponse = {
  code?: string;
  routes?: { distance?: number }[];
};

type OsrmTableResponse = {
  code?: string;
  durations?: (number | null)[][];
  distances?: (number | null)[][];
};

function roundCoordinate(value: number): string {
  return value.toFixed(5);
}

async function fetchDrivingDistance(
  originLat: number,
  originLng: number,
  lat: number,
  lng: number,
): Promise<DeliveryDistance> {
  const fallbackKm = haversineRoadKm(originLat, originLng, lat, lng);
  const fallback: DeliveryDistance = {
    distanceKm: fallbackKm,
    method: "haversine",
  };

  const { origin, isPublicDemo } = getOsrmOrigin();
  if (isPublicDemo) {
    if (publicOsrmGate.isCoolingDown()) {
      return fallback;
    }
    const turn = await publicOsrmGate.waitTurn();
    if (!turn) {
      return fallback;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);

  try {
    const url =
      `${origin}/route/v1/driving/${originLng},${originLat};${lng},${lat}` +
      "?overview=false&alternatives=false&steps=false";

    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": GEO_USER_AGENT, Accept: "application/json" },
      cache: "no-store",
    });

    if (!response.ok) {
      if (isPublicDemo) {
        publicOsrmGate.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
      }
      return fallback;
    }

    const data = (await response.json()) as OsrmResponse;
    const metres = data.code === "Ok" ? data.routes?.[0]?.distance : undefined;

    if (typeof metres !== "number" || !Number.isFinite(metres) || metres <= 0) {
      if (isPublicDemo) {
        publicOsrmGate.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
      }
      return fallback;
    }

    return {
      distanceKm: Math.max(
        metres / 1000,
        haversineRoadKm(originLat, originLng, lat, lng) / ROAD_FACTOR,
      ),
      method: "osrm",
    };
  } catch {
    if (isPublicDemo) {
      publicOsrmGate.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
    }
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Driving distance between two points. Calls the configured
 * OSRM origin (public demo by default, self-hosted when OSRM_BASE_URL is set)
 * with a 3.5s timeout, TTL cache, in-flight deduplication and a 15s failure
 * cooldown. Falls back to straight-line distance multiplied by 1.35 when the
 * service is slow, offline, or returns an error.
 */
export async function getDrivingDistanceKm(
  originLat: number,
  originLng: number,
  lat: number,
  lng: number,
): Promise<DeliveryDistance> {
  const key = [
    roundCoordinate(originLat),
    roundCoordinate(originLng),
    roundCoordinate(lat),
    roundCoordinate(lng),
  ].join(",");

  const cached = distanceCache.get(key);
  if (cached) {
    return cached;
  }

  return singleFlight(distanceInFlight, key, async () => {
    const result = await fetchDrivingDistance(originLat, originLng, lat, lng);
    if (result.method === "osrm") {
      distanceCache.set(key, result);
    }
    return result;
  });
}

/**
 * Driving duration/distance matrix from the OSRM Table API for the start
 * point plus the given stop coordinates. Same cache, throttle, timeout and
 * fallback contract as getDrivingDistanceKm: returns null on any failure so
 * callers keep the deterministic Haversine sequence from migration 016.
 */
export async function getOsrmTableMatrix(
  startLat: number,
  startLng: number,
  points: { lat: number; lng: number }[],
): Promise<OsrmMatrix | null> {
  if (points.length === 0) {
    return null;
  }

  const key = [
    `${roundCoordinate(startLat)},${roundCoordinate(startLng)}`,
    ...points.map(
      (point) => `${roundCoordinate(point.lat)},${roundCoordinate(point.lng)}`,
    ),
  ].join(";");

  const cached = matrixCache.get(key);
  if (cached) {
    return cached;
  }

  return singleFlight(matrixInFlight, key, async () => {
    const matrix = await fetchOsrmTableMatrix(startLat, startLng, points);
    if (matrix) {
      matrixCache.set(key, matrix);
    }
    return matrix;
  });
}

async function fetchOsrmTableMatrix(
  startLat: number,
  startLng: number,
  points: { lat: number; lng: number }[],
): Promise<OsrmMatrix | null> {
  const { origin, isPublicDemo } = getOsrmOrigin();
  if (isPublicDemo) {
    if (publicOsrmGate.isCoolingDown()) {
      return null;
    }
    const turn = await publicOsrmGate.waitTurn();
    if (!turn) {
      return null;
    }
  }

  const coordinates = [
    `${startLng},${startLat}`,
    ...points.map((point) => `${point.lng},${point.lat}`),
  ].join(";");
  const url =
    `${origin}/table/v1/driving/${coordinates}` +
    "?annotations=duration,distance&overview=false";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": GEO_USER_AGENT, Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      if (isPublicDemo) {
        publicOsrmGate.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
      }
      return null;
    }
    const data = (await response.json()) as OsrmTableResponse;
    if (data.code !== "Ok" || !data.durations || !data.distances) {
      if (isPublicDemo) {
        publicOsrmGate.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
      }
      return null;
    }
    const size = points.length + 1;
    if (data.durations.length !== size || data.distances.length !== size) {
      if (isPublicDemo) {
        publicOsrmGate.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
      }
      return null;
    }
    const toFiniteRows = (
      rows: (number | null)[][],
    ): number[][] | null => {
      const parsed: number[][] = [];
      for (const row of rows) {
        if (row.length !== size) {
          return null;
        }
        const parsedRow: number[] = [];
        for (const value of row) {
          if (typeof value !== "number" || !Number.isFinite(value)) {
            return null;
          }
          parsedRow.push(value);
        }
        parsed.push(parsedRow);
      }
      return parsed;
    };
    const durationsSec = toFiniteRows(data.durations);
    const distancesM = toFiniteRows(data.distances);
    if (!durationsSec || !distancesM) {
      if (isPublicDemo) {
        publicOsrmGate.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
      }
      return null;
    }
    return { durationsSec, distancesM };
  } catch {
    if (isPublicDemo) {
      publicOsrmGate.coolDown(PUBLIC_OSRM_COOLDOWN_MS);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type OptimizableTripStop = {
  id: string;
  kind: "pickup" | "delivery";
  /** Pickup stop ids that must be visited before this stop. */
  prerequisiteIds: string[];
};

export type OptimizedTripRoute = {
  orderedStops: OptimizableTripStop[];
  legKm: number[];
  legMinutes: number[];
  totalKm: number;
  /** Travel minutes plus the 016 service allowances (pickup 3, delivery 2). */
  totalMinutes: number;
};

const MAX_OPTIMIZATION_EVALUATIONS = 60000;

function serviceMinutes(kind: "pickup" | "delivery"): number {
  return kind === "pickup" ? 3 : 2;
}

function legMinutesFromSeconds(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

/**
 * Finds the fastest precedence-valid visiting order over the OSRM matrix by
 * exhaustive search with pruning (trips have at most 3 orders, so the stop
 * count stays small; beyond 9 pending stops this returns null and the
 * caller keeps the database sequence). Pure: no I/O, deterministic.
 */
export function findBestStopPermutation(
  stops: OptimizableTripStop[],
  matrix: OsrmMatrix,
): OptimizedTripRoute | null {
  if (stops.length === 0 || stops.length > 9) {
    return null;
  }
  const indexById = new Map<string, number>();
  stops.forEach((stop, index) => indexById.set(stop.id, index));
  const prerequisites: number[][] = stops.map((stop) => {
    const resolved: number[] = [];
    for (const prerequisiteId of stop.prerequisiteIds) {
      const index = indexById.get(prerequisiteId);
      if (index !== undefined) {
        resolved.push(index);
      }
    }
    return resolved;
  });

  let best: OptimizedTripRoute | null = null;
  let evaluations = 0;
  const placed: boolean[] = stops.map(() => false);
  const path: number[] = [];
  const legKmPath: number[] = [];
  const legMinPath: number[] = [];

  const visit = (fromMatrixIndex: number, cumKm: number, cumMin: number) => {
    evaluations += 1;
    if (evaluations > MAX_OPTIMIZATION_EVALUATIONS) {
      return;
    }
    if (path.length === stops.length) {
      if (
        !best ||
        cumMin < best.totalMinutes ||
        (cumMin === best.totalMinutes && cumKm < best.totalKm)
      ) {
        best = {
          orderedStops: path.map((index) => stops[index] as OptimizableTripStop),
          legKm: [...legKmPath],
          legMinutes: [...legMinPath],
          totalKm: cumKm,
          totalMinutes: cumMin,
        };
      }
      return;
    }
    // Prune against the best complete route found so far.
    if (best && cumMin >= best.totalMinutes) {
      return;
    }
    for (let i = 0; i < stops.length; i += 1) {
      if (placed[i]) {
        continue;
      }
      if (prerequisites[i]?.some((prerequisite) => !placed[prerequisite])) {
        continue;
      }
      const stop = stops[i] as OptimizableTripStop;
      const legSec = matrix.durationsSec[fromMatrixIndex]?.[i + 1];
      const legM = matrix.distancesM[fromMatrixIndex]?.[i + 1];
      if (typeof legSec !== "number" || typeof legM !== "number") {
        continue;
      }
      const legMin = legMinutesFromSeconds(legSec);
      const legKm = legM / 1000;
      placed[i] = true;
      path.push(i);
      legKmPath.push(legKm);
      legMinPath.push(legMin);
      visit(i + 1, cumKm + legKm, cumMin + legMin + serviceMinutes(stop.kind));
      path.pop();
      legKmPath.pop();
      legMinPath.pop();
      placed[i] = false;
    }
  };

  visit(0, 0, 0);
  return best;
}
