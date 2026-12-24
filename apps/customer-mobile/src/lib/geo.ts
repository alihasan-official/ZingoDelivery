export type GeoPoint = { latitude: number; longitude: number };

export const CHITTAGONG_CENTER: GeoPoint = {
  latitude: 22.3569,
  longitude: 91.7832,
};

/** Generous Chittagong City bounding box, matching the web geo routes. */
export const CHITTAGONG_BOUNDS = {
  south: 22.1,
  west: 91.6,
  north: 22.6,
  east: 92.0,
} as const;

const EARTH_RADIUS_KM = 6371.0088;
const ROAD_FACTOR = 1.35;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(value)));
}

/** Fallback road distance estimate used when OSRM is unavailable. */
export function haversineRoadKm(a: GeoPoint, b: GeoPoint): number {
  return haversineKm(a, b) * ROAD_FACTOR;
}

export function isWithinChittagong(point: GeoPoint): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= CHITTAGONG_BOUNDS.south &&
    point.latitude <= CHITTAGONG_BOUNDS.north &&
    point.longitude >= CHITTAGONG_BOUNDS.west &&
    point.longitude <= CHITTAGONG_BOUNDS.east
  );
}

export type ServiceArea = {
  id: string;
  name: string;
  city: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
};

export function matchServiceArea(
  point: GeoPoint,
  areas: readonly ServiceArea[],
): ServiceArea | null {
  let best: { area: ServiceArea; distanceKm: number } | null = null;
  for (const area of areas) {
    const distanceKm = haversineKm(point, {
      latitude: area.centerLat,
      longitude: area.centerLng,
    });
    if (distanceKm <= area.radiusKm && (!best || distanceKm < best.distanceKm)) {
      best = { area, distanceKm };
    }
  }
  return best?.area ?? null;
}

export function formatDistance(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) {
    return "—";
  }
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}
