import { haversineRoadKm, ROAD_FACTOR } from "@/lib/delivery/geo";

export type DistanceMethod = "osrm" | "haversine";

export type DeliveryDistance = {
  distanceKm: number;
  method: DistanceMethod;
};

const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";
const OSRM_TIMEOUT_MS = 3500;
const USER_AGENT = "ZingoDelivery-CTG/1.0";

type OsrmResponse = {
  code?: string;
  routes?: { distance?: number }[];
};

/**
 * Driving distance from the zone hub to the delivery pin. Calls the public
 * OSRM server with a 3.5s timeout and falls back to straight-line distance
 * multiplied by 1.35 when the service is slow, offline, or returns an error.
 */
export async function getDrivingDistanceKm(
  hubLat: number,
  hubLng: number,
  lat: number,
  lng: number,
): Promise<DeliveryDistance> {
  const fallbackKm = haversineRoadKm(hubLat, hubLng, lat, lng);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);

  try {
    const url =
      `${OSRM_BASE}/${hubLng},${hubLat};${lng},${lat}` +
      "?overview=false&alternatives=false&steps=false";

    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      cache: "no-store",
    });

    if (!response.ok) {
      return { distanceKm: fallbackKm, method: "haversine" };
    }

    const data = (await response.json()) as OsrmResponse;
    const metres = data.code === "Ok" ? data.routes?.[0]?.distance : undefined;

    if (typeof metres !== "number" || !Number.isFinite(metres) || metres <= 0) {
      return { distanceKm: fallbackKm, method: "haversine" };
    }

    return {
      distanceKm: Math.max(metres / 1000, haversineRoadKm(hubLat, hubLng, lat, lng) / ROAD_FACTOR),
      method: "osrm",
    };
  } catch {
    return { distanceKm: fallbackKm, method: "haversine" };
  } finally {
    clearTimeout(timer);
  }
}

export type OsrmMatrix = {
  /** Seconds between every pair of points; index 0 is the start point. */
  durationsSec: number[][];
  /** Metres between every pair of points; index 0 is the start point. */
  distancesM: number[][];
};

type OsrmTableResponse = {
  code?: string;
  durations?: (number | null)[][];
  distances?: (number | null)[][];
};

/**
 * Driving duration/distance matrix from the OSRM Table API for the start
 * point plus the given stop coordinates. Same timeout/fallback contract as
 * getDrivingDistanceKm: returns null on any failure so callers keep the
 * deterministic Haversine sequence from migration 016.
 */
export async function getOsrmTableMatrix(
  startLat: number,
  startLng: number,
  points: { lat: number; lng: number }[],
): Promise<OsrmMatrix | null> {
  if (points.length === 0) {
    return null;
  }
  const coordinates = [
    `${startLng},${startLat}`,
    ...points.map((point) => `${point.lng},${point.lat}`),
  ].join(";");
  const url = `https://router.project-osrm.org/table/v1/driving/${coordinates}?annotations=duration,distance&overview=false`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as OsrmTableResponse;
    if (data.code !== "Ok" || !data.durations || !data.distances) {
      return null;
    }
    const size = points.length + 1;
    if (data.durations.length !== size || data.distances.length !== size) {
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
      return null;
    }
    return { durationsSec, distancesM };
  } catch {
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
