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
