import type {
  Coords,
  OrderWithDistance,
  RiderActiveOrder,
  RiderTrip,
} from "@/rider/types";

import type { MapMarker } from "@/components/map/TileMap";

function shortLabel(orderNumber: string): string {
  const digits = orderNumber.replace(/[^0-9]/g, "");
  if (digits.length >= 4) {
    return `#${digits.slice(-4)}`;
  }
  return orderNumber.length > 8 ? orderNumber.slice(-8) : orderNumber;
}

function riderMarker(coords: Coords | null): MapMarker[] {
  if (!coords) {
    return [];
  }
  return [
    {
      id: "rider",
      lat: coords.lat,
      lng: coords.lng,
      kind: "rider",
      label: "You",
    },
  ];
}

/** Pins for the nearest available orders: pickup (amber) and drop-off (red). */
export function poolMapMarkers(
  orders: OrderWithDistance[],
  coords: Coords | null,
  limit = 4,
): MapMarker[] {
  const markers: MapMarker[] = riderMarker(coords);
  const nearest = [...orders]
    .sort((a, b) => {
      const aDistance = a.nearest_distance_km ?? Number.POSITIVE_INFINITY;
      const bDistance = b.nearest_distance_km ?? Number.POSITIVE_INFINITY;
      return aDistance - bDistance;
    })
    .slice(0, limit);

  nearest.forEach((order, index) => {
    const label = shortLabel(order.order_number);
    const pickup = order.pickup_stops.find(
      (stop) =>
        Number.isFinite(stop.lat) &&
        Number.isFinite(stop.lng) &&
        stop.lat !== null &&
        stop.lng !== null,
    );
    if (pickup && pickup.lat !== null && pickup.lng !== null) {
      markers.push({
        id: `${order.id}:pickup`,
        lat: pickup.lat,
        lng: pickup.lng,
        kind: "pickup",
        label,
        highlighted: index === 0,
      });
    }
    if (order.delivery_lat !== null && order.delivery_lng !== null) {
      markers.push({
        id: `${order.id}:dropoff`,
        lat: order.delivery_lat,
        lng: order.delivery_lng,
        kind: "dropoff",
        label,
        highlighted: index === 0,
      });
    }
  });

  return markers;
}

/** Pins for one active single order: all pickups, drop-off and the rider. */
export function activeOrderMapMarkers(
  order: RiderActiveOrder,
  coords: Coords | null,
): MapMarker[] {
  const markers = riderMarker(coords);
  order.pickup_stops.forEach((stop, index) => {
    if (stop.lat === null || stop.lng === null) {
      return;
    }
    markers.push({
      id: `pickup:${stop.stop_key ?? index}`,
      lat: stop.lat,
      lng: stop.lng,
      kind: "pickup",
      label: stop.label,
      highlighted: order.status === "ready_for_pickup",
    });
  });
  if (order.delivery_lat !== null && order.delivery_lng !== null) {
    markers.push({
      id: `dropoff:${order.id}`,
      lat: order.delivery_lat,
      lng: order.delivery_lng,
      kind: "dropoff",
      label: order.customer_name || "Drop-off",
      highlighted: order.status === "out_for_delivery",
    });
  }
  return markers;
}

/** Pins for every stop of an active trip, highlighting the next stop. */
export function tripMapMarkers(
  trip: RiderTrip,
  coords: Coords | null,
): MapMarker[] {
  const markers = riderMarker(coords);
  trip.stops.forEach((stop) => {
    if (stop.lat === null || stop.lng === null) {
      return;
    }
    markers.push({
      id: `stop:${stop.id}`,
      lat: stop.lat,
      lng: stop.lng,
      kind: stop.kind === "pickup" ? "pickup" : "stop",
      label: `${stop.sequence}. ${stop.label}`,
      highlighted: stop.is_next,
    });
  });
  return markers;
}

/** Approximate centre of a set of coordinates, or the rider position. */
export function mapCenterForMarkers(
  markers: MapMarker[],
  fallback: Coords | null,
): Coords | null {
  if (markers.length === 0) {
    return fallback;
  }
  const totals = markers.reduce(
    (sum, marker) => ({ lat: sum.lat + marker.lat, lng: sum.lng + marker.lng }),
    { lat: 0, lng: 0 },
  );
  return {
    lat: totals.lat / markers.length,
    lng: totals.lng / markers.length,
  };
}
