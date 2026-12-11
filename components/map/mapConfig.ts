"use client";

import L from "leaflet";

export type MapPoint = { lat: number; lng: number };

/** A pickup stop that has usable map coordinates. */
export type RiderRouteStop = MapPoint & {
  label: string;
  kind: "hub" | "supplier";
};

export const CHITTAGONG_CENTER: MapPoint = { lat: 22.3569, lng: 91.7832 };

/** Generous box around Chittagong City used to keep the map local. */
export const CHITTAGONG_BOUNDS = {
  south: 22.1,
  west: 91.6,
  north: 22.6,
  east: 92.0,
};

/** Nominatim viewbox: left,top,right,bottom (lon,lat,lon,lat). */
export const CHITTAGONG_SEARCH_VIEWBOX = "91.70,22.45,91.90,22.22";

export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** Standard OpenStreetMap raster tiles. No API key, no watermark. */
const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export type QuickArea = MapPoint & { name: string };

/** Common Chittagong neighbourhoods used as one-tap pin shortcuts. */
export const CHITTAGONG_AREAS: QuickArea[] = [
  { name: "GEC", lat: 22.3591, lng: 91.8215 },
  { name: "Agrabad", lat: 22.3272, lng: 91.8026 },
  { name: "Nasirabad", lat: 22.3747, lng: 91.8154 },
  { name: "Halishahar", lat: 22.3374, lng: 91.7822 },
  { name: "Pahartali", lat: 22.3654, lng: 91.779 },
  { name: "Bahaddarhat", lat: 22.3376, lng: 91.8468 },
  { name: "Chawkbazar", lat: 22.3416, lng: 91.8354 },
  { name: "Muradpur", lat: 22.3636, lng: 91.8343 },
  { name: "Khulshi", lat: 22.3599, lng: 91.7996 },
  { name: "Chandgaon", lat: 22.3833, lng: 91.8333 },
  { name: "Patenga", lat: 22.2386, lng: 91.7898 },
];

export function isValidPoint(point: MapPoint | null | undefined): point is MapPoint {
  return (
    point !== null &&
    point !== undefined &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

/**
 * Adds the standard OpenStreetMap basemap. No API key is required and no
 * vendor watermark is injected into the tiles.
 */
export function addChittagongBaseLayer(map: L.Map): L.TileLayer {
  return L.tileLayer(OSM_TILES, {
    maxZoom: 19,
    attribution: OSM_ATTRIBUTION,
  }).addTo(map);
}

export function createMap(map: HTMLElement, center: MapPoint): L.Map {
  return L.map(map, {
    center: [center.lat, center.lng],
    zoom: 13,
    minZoom: 10,
    maxZoom: 19,
    scrollWheelZoom: false,
    zoomControl: true,
    maxBounds: L.latLngBounds(
      [CHITTAGONG_BOUNDS.south, CHITTAGONG_BOUNDS.west],
      [CHITTAGONG_BOUNDS.north, CHITTAGONG_BOUNDS.east],
    ),
    maxBoundsViscosity: 0.4,
  });
}

export function fitMapToPoints(map: L.Map, points: MapPoint[]): void {
  const valid = points.filter(isValidPoint);

  if (valid.length === 0) {
    map.setView([CHITTAGONG_CENTER.lat, CHITTAGONG_CENTER.lng], 13);
    return;
  }

  if (valid.length === 1) {
    map.setView([valid[0].lat, valid[0].lng], 15, { animate: true });
    return;
  }

  const bounds = L.latLngBounds(
    valid.map((point) => [point.lat, point.lng] as [number, number]),
  );
  map.fitBounds(bounds, { padding: [38, 38], maxZoom: 16, animate: true });
}

const PIN_SHADOW =
  "filter: drop-shadow(0 6px 10px rgba(15, 23, 42, 0.28));";

const CUSTOMER_PIN_SVG = `<svg viewBox="0 0 36 46" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="${PIN_SHADOW}">
  <path d="M18 45s15-14.8 15-27A15 15 0 1 0 3 18c0 12.2 15 27 15 27Z" fill="#ea580c" stroke="#9a3412" stroke-width="1.5"/>
  <circle cx="18" cy="18" r="5.5" fill="white"/>
</svg>`;

const HUB_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M3 9l1.5-5h15L21 9"/>
  <path d="M3 9h18"/>
  <path d="M5 9v11h14V9"/>
  <path d="M9 20v-6h6v6"/>
</svg>`;

const BIKE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <circle cx="5.5" cy="17.5" r="3.5"/>
  <circle cx="18.5" cy="17.5" r="3.5"/>
  <path d="M15 6h-3l-2 5h5l-2 4"/>
  <path d="M15 6l2 4h2"/>
  <path d="M12 17.5V14l-3-3 4-3 2 3h2"/>
</svg>`;

/** Orange pin used for the customer's exact drop-off point. */
export function createCustomerPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "zingo-marker",
    html: `<span class="zingo-marker-inner">
      <span class="zingo-pulse-ring zingo-pin-ring"></span>
      ${CUSTOMER_PIN_SVG}
    </span>`,
    iconSize: [36, 46],
    iconAnchor: [18, 45],
    popupAnchor: [0, -40],
  });
}

/** Amber pin used for a partner dokan (supplier) pickup stop. */
export function createDokanPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "zingo-marker",
    html: `<span class="zingo-marker-inner">
      <span class="zingo-marker-pin zingo-marker-pin-amber">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 10h16"/>
          <path d="M5 10V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V10"/>
          <path d="M4 10v9h16v-9"/>
          <path d="M9 19v-5h6v5"/>
        </svg>
      </span>
    </span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

/** Small store badge used for the Zingo hub / zone origin. */
export function createHubPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "zingo-marker",
    html: `<span class="zingo-marker-inner">
      <span class="zingo-hub-marker">${HUB_SVG}</span>
    </span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

/** Green circular bike badge used for the rider's live position. */
export function createRiderBikeIcon(): L.DivIcon {
  return L.divIcon({
    className: "zingo-marker",
    html: `<span class="zingo-marker-inner">
      <span class="zingo-pulse-ring zingo-pulse-ring-green"></span>
      <span class="zingo-rider-marker">${BIKE_SVG}</span>
    </span>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [0, -22],
  });
}
