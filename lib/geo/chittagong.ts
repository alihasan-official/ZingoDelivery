export type GeoPoint = { lat: number; lng: number };

export const CHITTAGONG_CENTER: GeoPoint = { lat: 22.3569, lng: 91.7832 };

/** Generous box around Chittagong City used to keep the map local. */
export const CHITTAGONG_BOUNDS = {
  south: 22.1,
  west: 91.6,
  north: 22.6,
  east: 92.0,
} as const;

/** Nominatim viewbox: left,top,right,bottom (lon,lat,lon,lat). */
export const CHITTAGONG_SEARCH_VIEWBOX = [
  CHITTAGONG_BOUNDS.west,
  CHITTAGONG_BOUNDS.north,
  CHITTAGONG_BOUNDS.east,
  CHITTAGONG_BOUNDS.south,
].join(",");

/** True when a point is inside the delivery city shown on the map. */
export function isWithinChittagong(point: GeoPoint): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= CHITTAGONG_BOUNDS.south &&
    point.lat <= CHITTAGONG_BOUNDS.north &&
    point.lng >= CHITTAGONG_BOUNDS.west &&
    point.lng <= CHITTAGONG_BOUNDS.east
  );
}
