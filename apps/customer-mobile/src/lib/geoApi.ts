import { supabase } from "@/lib/supabase";
import { haversineRoadKm, type GeoPoint } from "@/lib/geo";

/**
 * Optional web origin hosting /api/geo/*. When unset (or when the request
 * fails) the app falls back to a local haversine estimate so deliveries can
 * still be quoted offline.
 */
function getWebOrigin(): string | null {
  const raw =
    process.env.EXPO_PUBLIC_WEB_URL ?? process.env.EXPO_PUBLIC_API_URL ?? "";
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : null;
}

async function authorizationHeader(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? `Bearer ${token}` : null;
  } catch {
    return null;
  }
}

export type RouteEstimate = {
  distanceKm: number;
  durationSec: number | null;
  source: "osrm" | "haversine";
};

export async function estimateRouteDistance(
  from: GeoPoint,
  to: GeoPoint,
): Promise<RouteEstimate> {
  const origin = getWebOrigin();
  const header = await authorizationHeader();
  if (origin && header) {
    try {
      const points = `${from.latitude.toFixed(6)},${from.longitude.toFixed(6)};${to.latitude.toFixed(6)},${to.longitude.toFixed(6)}`;
      const response = await fetch(
        `${origin}/api/geo/route?points=${encodeURIComponent(points)}`,
        { headers: { Authorization: header, Accept: "application/json" } },
      );
      if (response.ok) {
        const payload = (await response.json()) as {
          distanceKm?: unknown;
          durationSec?: unknown;
        };
        if (
          typeof payload.distanceKm === "number" &&
          Number.isFinite(payload.distanceKm) &&
          payload.distanceKm > 0
        ) {
          return {
            distanceKm: payload.distanceKm,
            durationSec:
              typeof payload.durationSec === "number" &&
              Number.isFinite(payload.durationSec)
                ? payload.durationSec
                : null,
            source: "osrm",
          };
        }
      }
    } catch {
      // Offline or upstream unavailable: use the local estimate below.
    }
  }
  return {
    distanceKm: haversineRoadKm(from, to),
    durationSec: null,
    source: "haversine",
  };
}

export type PlaceSearchResult = {
  displayName: string;
  latitude: number;
  longitude: number;
};

export async function searchPlaces(
  query: string,
): Promise<{ results: PlaceSearchResult[]; configured: boolean }> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { results: [], configured: Boolean(getWebOrigin()) };
  }
  const origin = getWebOrigin();
  if (!origin) {
    return { results: [], configured: false };
  }
  const header = await authorizationHeader();
  if (!header) {
    return { results: [], configured: true };
  }
  const response = await fetch(
    `${origin}/api/geo/search?q=${encodeURIComponent(trimmed)}`,
    { headers: { Authorization: header, Accept: "application/json" } },
  );
  if (!response.ok) {
    if (response.status === 503) {
      return { results: [], configured: true };
    }
    throw new Error("Address search is unavailable right now.");
  }
  const payload = (await response.json()) as {
    results?: Array<{ display_name?: unknown; lat?: unknown; lon?: unknown }>;
  };
  const results: PlaceSearchResult[] = [];
  for (const item of payload.results ?? []) {
    const latitude = Number(item.lat);
    const longitude = Number(item.lon);
    if (
      typeof item.display_name === "string" &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude)
    ) {
      results.push({
        displayName: item.display_name,
        latitude,
        longitude,
      });
    }
  }
  return { results, configured: true };
}
