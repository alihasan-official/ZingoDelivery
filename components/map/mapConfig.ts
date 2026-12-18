"use client";

import L from "leaflet";

import {
  CHITTAGONG_BOUNDS,
  CHITTAGONG_CENTER,
  CHITTAGONG_SEARCH_VIEWBOX,
  isWithinChittagong,
  type GeoPoint,
} from "@/lib/geo/chittagong";

export type MapPoint = GeoPoint;
export { CHITTAGONG_BOUNDS, CHITTAGONG_CENTER, isWithinChittagong };
export { CHITTAGONG_SEARCH_VIEWBOX };

export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const DEFAULT_OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

/**
 * OSM raster tiles by default (no API key). Point this at a self-hosted or
 * policy-approved OSM tile server in production when traffic grows.
 */
function resolveTileUrl(): string {
  const configured = process.env.NEXT_PUBLIC_MAP_TILE_URL?.trim();
  if (
    configured &&
    /^https?:\/\//i.test(configured) &&
    configured.includes("{z}") &&
    configured.includes("{x}") &&
    configured.includes("{y}")
  ) {
    return configured;
  }
  return DEFAULT_OSM_TILES;
}

const MAP_TILE_URL = resolveTileUrl();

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
  // Only request tiles that can appear inside the Chittagong map bounds.
  const tileFetchBounds = L.latLngBounds(
    [CHITTAGONG_BOUNDS.south - 0.15, CHITTAGONG_BOUNDS.west - 0.15],
    [CHITTAGONG_BOUNDS.north + 0.15, CHITTAGONG_BOUNDS.east + 0.15],
  );
  return L.tileLayer(MAP_TILE_URL, {
    minZoom: 10,
    maxZoom: 19,
    maxNativeZoom: 19,
    bounds: tileFetchBounds,
    noWrap: true,
    updateWhenIdle: true,
    updateWhenZooming: false,
    keepBuffer: 2,
    // Keep 1x tiles to avoid doubling tile requests on high-DPI phones.
    detectRetina: false,
    crossOrigin: false,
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
  <path d="M18 45s15-14.8 15-27A15 15 0 1 0 3 18c0 12.2 15 27 15 27Z" fill="#059669" stroke="#064e3b" stroke-width="1.5"/>
  <circle cx="18" cy="18" r="5.5" fill="white"/>
</svg>`;

const ORIGIN_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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

/** Emerald pin used for the customer's exact drop-off point. */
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

/** Small store badge used for the Zingo origin / zone origin. */
export function createOriginPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "zingo-marker",
    html: `<span class="zingo-marker-inner">
      <span class="zingo-origin-marker">${ORIGIN_SVG}</span>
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
