import type {
  Coords,
  OrderWithDistance,
  RiderOpenTrip,
  RiderPoolOrder,
  TripWithDistance,
} from "@/rider/types";

const EARTH_RADIUS_KM = 6371.0088;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in kilometres between two coordinates. */
export function haversineKm(a: Coords, b: Coords): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isValidCoords(lat: number | null, lng: number | null): boolean {
  return (
    lat !== null &&
    lng !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function nearestPickupCoords(order: RiderPoolOrder, from: Coords): number | null {
  let best: number | null = null;

  for (const stop of order.pickup_stops) {
    if (!isValidCoords(stop.lat, stop.lng)) {
      continue;
    }
    const distance = haversineKm(from, {
      lat: stop.lat as number,
      lng: stop.lng as number,
    });
    if (best === null || distance < best) {
      best = distance;
    }
  }

  if (best === null && isValidCoords(order.origin_lat, order.origin_lng)) {
    best = haversineKm(from, {
      lat: order.origin_lat as number,
      lng: order.origin_lng as number,
    });
  }

  return best;
}

/**
 * Computes proximity metrics for a pool order against the rider's current
 * coordinates. Proximity is the closer of the pickup plan (origin or supplier
 * stops) and the customer's drop-off pin, so an order is surfaced when either
 * end is near the rider.
 */
export function attachDistance(
  order: RiderPoolOrder,
  rider: Coords | null,
  radiusKm: number,
): OrderWithDistance {
  if (!rider) {
    return {
      ...order,
      pickup_distance_km: order.pickup_distance_km ?? null,
      delivery_distance_km: order.delivery_distance_km ?? null,
      nearest_distance_km: order.nearest_distance_km ?? null,
      nearest_kind: order.nearest_kind ?? null,
      in_radius: order.nearest_distance_km
        ? order.nearest_distance_km <= radiusKm
        : false,
    };
  }

  const pickup = nearestPickupCoords(order, rider);
  const delivery = isValidCoords(order.delivery_lat, order.delivery_lng)
    ? haversineKm(rider, {
        lat: order.delivery_lat as number,
        lng: order.delivery_lng as number,
      })
    : null;

  let nearest: number | null = null;
  let nearestKind: "pickup" | "delivery" | null = null;

  if (pickup !== null) {
    nearest = pickup;
    nearestKind = "pickup";
  }
  if (delivery !== null && (nearest === null || delivery < nearest)) {
    nearest = delivery;
    nearestKind = "delivery";
  }

  return {
    ...order,
    pickup_distance_km: pickup,
    delivery_distance_km: delivery,
    nearest_distance_km: nearest,
    nearest_kind: nearestKind,
    in_radius: nearest !== null && nearest <= radiusKm,
  };
}

export function nearestTripDistanceKm(
  trip: RiderOpenTrip,
  rider: Coords,
): number | null {
  let nearest: number | null = null;
  for (const order of trip.orders) {
    if (!isValidCoords(order.delivery_lat, order.delivery_lng)) {
      continue;
    }
    const distance = haversineKm(rider, {
      lat: order.delivery_lat as number,
      lng: order.delivery_lng as number,
    });
    if (nearest === null || distance < nearest) {
      nearest = distance;
    }
  }
  return nearest;
}

/** Annotates an open trip with its closest drop-off distance to the rider. */
export function attachTripDistance(
  trip: RiderOpenTrip,
  rider: Coords | null,
  radiusKm: number,
): TripWithDistance {
  const distance = rider ? nearestTripDistanceKm(trip, rider) : null;
  return {
    ...trip,
    distance_km: distance,
    in_radius: distance === null ? rider === null : distance <= radiusKm,
  };
}

export function mapsSearchUrl(query: string): string;
export function mapsSearchUrl(
  lat: number | null,
  lng: number | null,
  address: string,
): string;
export function mapsSearchUrl(
  first: string | number | null,
  second?: number | null,
  third?: string,
): string {
  if (typeof first === "string" || first === null) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      typeof first === "string" ? first : "",
    )}`;
  }
  if (isValidCoords(first, second ?? null)) {
    return `https://www.google.com/maps/search/?api=1&query=${first},${second}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    third ?? "",
  )}`;
}

export function mapsDirectionsUrl(lat: number | null, lng: number | null): string;
export function mapsDirectionsUrl(
  lat: number | null,
  lng: number | null,
  address: string,
): string;
export function mapsDirectionsUrl(
  lat: number | null,
  lng: number | null,
  address?: string,
): string {
  if (isValidCoords(lat, lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    address ?? "",
  )}&travelmode=driving`;
}

export function telUrl(phone: string): string {
  return `tel:${phone.replace(/[^0-9+]/g, "")}`;
}
