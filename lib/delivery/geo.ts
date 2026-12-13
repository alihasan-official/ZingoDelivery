const EARTH_RADIUS_KM = 6371.0088;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in kilometres between two WGS84 points. */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const ROAD_FACTOR = 1.35;

/** Canonical fallback speed (km/h) when OSRM is unavailable. Matches the
 * PostgreSQL trip sequencer (migrations 016/026) so rider, customer and
 * admin estimates cannot drift apart. */
export const FALLBACK_SPEED_KMH = 25;

/** Service allowances at a stop, shared with the SQL sequencer. */
export const PICKUP_SERVICE_MIN = 3;
export const DELIVERY_SERVICE_MIN = 2;

export function serviceMinutesForKind(kind: "pickup" | "delivery"): number {
  return kind === "pickup" ? PICKUP_SERVICE_MIN : DELIVERY_SERVICE_MIN;
}

/**
 * Rider-facing estimate for a single leg. Uses the same fallback speed as the
 * SQL sequencer so dispatch, trip and rider screens cannot drift apart.
 */
export function estimateMinutesForKm(
  km: number,
  serviceMin = DELIVERY_SERVICE_MIN,
): number {
  if (!Number.isFinite(km) || km <= 0) {
    return serviceMin;
  }

  return Math.max(
    serviceMin,
    Math.ceil((km / FALLBACK_SPEED_KMH) * 60) + serviceMin,
  );
}

export function haversineRoadKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  return haversineKm(lat1, lng1, lat2, lng2) * ROAD_FACTOR;
}
