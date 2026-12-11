"use client";

import L from "leaflet";
import { Crosshair, Navigation, Route } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  addChittagongBaseLayer,
  createCustomerPinIcon,
  createDokanPinIcon,
  createHubPinIcon,
  createMap,
  createRiderBikeIcon,
  fitMapToPoints,
  isValidPoint,
  type MapPoint,
  type RiderRouteStop,
} from "@/components/map/mapConfig";
import { haversineKm } from "@/lib/delivery/geo";
import { formatNumber } from "@/lib/utils/format";

type OsrmCoordinate = [number, number];

type OsrmResponse = {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: { coordinates?: OsrmCoordinate[] };
  }[];
};

type RouteState = {
  geometry: [number, number][];
  distanceKm: number;
  etaMin: number;
  source: "osrm" | "fallback";
};

const ROUTE_ORANGE = "#F97316";
const ROUTE_CASING = "#ffffff";

function coordinateKey(point: MapPoint): string {
  return `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`;
}

function dedupeWaypoints(points: MapPoint[]): MapPoint[] {
  const clean: MapPoint[] = [];

  for (const point of points) {
    if (!isValidPoint(point)) {
      continue;
    }

    const previous = clean[clean.length - 1];
    if (previous && coordinateKey(previous) === coordinateKey(point)) {
      continue;
    }

    clean.push(point);
  }

  return clean;
}

function fallbackRoute(points: MapPoint[]): RouteState {
  let distanceKm = 0;

  for (let index = 1; index < points.length; index += 1) {
    distanceKm +=
      haversineKm(
        points[index - 1].lat,
        points[index - 1].lng,
        points[index].lat,
        points[index].lng,
      ) * 1.35;
  }

  return {
    geometry: points.map((point) => [point.lat, point.lng] as [number, number]),
    distanceKm,
    etaMin: Math.max(1, Math.round((distanceKm / 22) * 60)),
    source: "fallback",
  };
}

function parseRoute(points: MapPoint[], data: OsrmResponse): RouteState | null {
  const route = data.code === "Ok" ? data.routes?.[0] : undefined;
  const coordinates = route?.geometry?.coordinates;

  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return null;
  }

  const geometry: [number, number][] = [];

  for (const coordinate of coordinates) {
    if (
      Array.isArray(coordinate) &&
      typeof coordinate[0] === "number" &&
      typeof coordinate[1] === "number"
    ) {
      geometry.push([coordinate[1], coordinate[0]]);
    }
  }

  if (geometry.length < 2) {
    return null;
  }

  const fallback = fallbackRoute(points);
  const distanceKm =
    typeof route?.distance === "number" && route.distance > 0
      ? route.distance / 1000
      : fallback.distanceKm;
  const etaMin =
    typeof route?.duration === "number" && route.duration > 0
      ? route.duration / 60
      : fallback.etaMin;

  return {
    geometry,
    distanceKm,
    etaMin: Math.max(1, Math.round(etaMin)),
    source: "osrm",
  };
}

export type RiderRouteMapInnerProps = {
  rider: MapPoint | null;
  hub: MapPoint;
  stops: RiderRouteStop[];
  dropoff: MapPoint | null;
  dropoffLabel: string;
  nextTarget: MapPoint | null;
  nextLabel: string;
  className?: string;
};

export default function RiderRouteMapInner({
  rider,
  hub,
  stops,
  dropoff,
  dropoffLabel,
  nextTarget,
  nextLabel,
  className = "h-60 w-full",
}: RiderRouteMapInnerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const riderMarkerRef = useRef<L.Marker | null>(null);
  const dropoffMarkerRef = useRef<L.Marker | null>(null);
  const stopLayerRef = useRef<L.LayerGroup | null>(null);
  const casingRef = useRef<L.Polyline | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const routeCacheRef = useRef<{
    from: MapPoint;
    dropoff: MapPoint | null;
    stopKey: string;
    at: number;
    state: RouteState;
  } | null>(null);
  const [routeState, setRouteState] = useState<RouteState | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  const stopKey = useMemo(
    () =>
      stops
        .map(
          (stop) =>
            `${stop.kind}:${stop.label}:${stop.lat.toFixed(5)},${stop.lng.toFixed(5)}`,
        )
        .join("|"),
    [stops],
  );

  // `stops` is rebuilt by the parent on every render; keep a stable array so
  // Leaflet markers are only recreated when the actual stops change.
  const stableStops = useMemo(() => stops, [stopKey]);

  const waypoints = useMemo(() => {
    const points: MapPoint[] = [rider ?? hub, ...stableStops];

    if (dropoff) {
      points.push(dropoff);
    }

    return dedupeWaypoints(points);
  }, [rider, hub, stableStops, dropoff]);

  // Create the map once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const map = createMap(container, hub);
    map.zoomControl.remove();
    addChittagongBaseLayer(map);
    mapRef.current = map;
    stopLayerRef.current = L.layerGroup().addTo(map);

    const timer = window.setTimeout(() => map.invalidateSize(), 140);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      riderMarkerRef.current = null;
      dropoffMarkerRef.current = null;
      stopLayerRef.current = null;
      casingRef.current = null;
      routeRef.current = null;
    };
  }, [hub.lat, hub.lng]);

  // Rider marker follows the live GPS fix (or the hub fallback).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const point = rider ?? hub;

    if (riderMarkerRef.current) {
      riderMarkerRef.current.setLatLng([point.lat, point.lng]);
    } else {
      const marker = L.marker([point.lat, point.lng], {
        icon: createRiderBikeIcon(),
        keyboard: false,
        zIndexOffset: 700,
      }).addTo(map);
      marker.bindTooltip("Your live position", {
        direction: "top",
        offset: [0, -20],
      });
      riderMarkerRef.current = marker;
    }
  }, [rider, hub.lat, hub.lng]);

  // Pickup stop pins only rebuild when the stops themselves change.
  useEffect(() => {
    const layer = stopLayerRef.current;
    if (!layer) {
      return;
    }

    layer.clearLayers();

    stableStops.forEach((stop, index) => {
      const marker = L.marker([stop.lat, stop.lng], {
        icon: stop.kind === "hub" ? createHubPinIcon() : createDokanPinIcon(),
        keyboard: false,
        zIndexOffset: 500,
      });
      marker.bindTooltip(`${index + 1}. ${stop.label}`, {
        direction: "top",
        offset: [0, -18],
      });
      layer.addLayer(marker);
    });
  }, [stableStops]);

  // Customer drop-off pin.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!dropoff) {
      dropoffMarkerRef.current?.remove();
      dropoffMarkerRef.current = null;
      return;
    }

    if (dropoffMarkerRef.current) {
      dropoffMarkerRef.current.setLatLng([dropoff.lat, dropoff.lng]);
    } else {
      const marker = L.marker([dropoff.lat, dropoff.lng], {
        icon: createCustomerPinIcon(),
        keyboard: false,
        zIndexOffset: 600,
      }).addTo(map);
      marker.bindTooltip(dropoffLabel || "Customer drop-off", {
        direction: "top",
        offset: [0, -38],
      });
      dropoffMarkerRef.current = marker;
    }
  }, [dropoff, dropoffLabel]);

  // Fetch the real OSRM multi-stop road route.
  useEffect(() => {
    if (waypoints.length < 2) {
      setRouteState(null);
      setRouteLoading(false);
      casingRef.current?.remove();
      routeRef.current?.remove();
      casingRef.current = null;
      routeRef.current = null;
      return;
    }

    const now = Date.now();
    const cache = routeCacheRef.current;
    const from = waypoints[0];
    const finalDropoff = dropoff;

    if (
      cache &&
      cache.stopKey === stopKey &&
      cache.dropoff?.lat === finalDropoff?.lat &&
      cache.dropoff?.lng === finalDropoff?.lng &&
      haversineKm(cache.from.lat, cache.from.lng, from.lat, from.lng) < 0.12 &&
      now - cache.at < 20_000
    ) {
      setRouteState(cache.state);
      setRouteLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    let cancelled = false;

    setRouteLoading(true);

    const coords = waypoints
      .map((point) => `${point.lng},${point.lat}`)
      .join(";");
    const url =
      `https://router.project-osrm.org/route/v1/driving/${coords}` +
      "?overview=full&geometries=geojson&alternatives=false&steps=false";

    fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: OsrmResponse | null) => {
        if (cancelled) {
          return;
        }

        const parsed = data ? parseRoute(waypoints, data) : null;
        const next = parsed ?? fallbackRoute(waypoints);

        routeCacheRef.current = {
          from,
          dropoff: finalDropoff,
          stopKey,
          at: Date.now(),
          state: next,
        };
        setRouteState(next);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }

        const next = fallbackRoute(waypoints);
        routeCacheRef.current = {
          from,
          dropoff: finalDropoff,
          stopKey,
          at: Date.now(),
          state: next,
        };
        setRouteState(next);
      })
      .finally(() => {
        window.clearTimeout(timer);
        if (!cancelled) {
          setRouteLoading(false);
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [waypoints, stopKey, dropoff]);

  // Draw a white casing plus the Zingo orange route so the road path pops on
  // every basemap tile.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!routeState || routeState.geometry.length < 2) {
      casingRef.current?.remove();
      routeRef.current?.remove();
      casingRef.current = null;
      routeRef.current = null;
      return;
    }

    const geometry = routeState.geometry;
    const fallback = routeState.source === "fallback";

    if (casingRef.current && routeRef.current) {
      casingRef.current.setLatLngs(geometry);
      routeRef.current.setLatLngs(geometry);
      casingRef.current.setStyle({ dashArray: fallback ? "6 8" : undefined });
      routeRef.current.setStyle({
        dashArray: fallback ? "6 8" : undefined,
        opacity: fallback ? 0.75 : 0.95,
      });
      return;
    }

    casingRef.current = L.polyline(geometry, {
      color: ROUTE_CASING,
      weight: fallback ? 5 : 7,
      opacity: 0.95,
      lineCap: "round",
      lineJoin: "round",
      dashArray: fallback ? "6 8" : undefined,
    }).addTo(map);

    routeRef.current = L.polyline(geometry, {
      color: ROUTE_ORANGE,
      weight: fallback ? 3 : 4.5,
      opacity: fallback ? 0.75 : 0.95,
      lineCap: "round",
      lineJoin: "round",
      dashArray: fallback ? "6 8" : undefined,
    }).addTo(map);
  }, [routeState]);

  // Fit the whole journey once per order / stop set.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const points = [...waypoints];

    if (points.length > 0) {
      fitMapToPoints(map, points);
    }
    // Only re-frame when the journey changes, not on every 4s GPS tick.
  }, [stopKey, dropoff?.lat, dropoff?.lng, hub.lat, hub.lng, waypoints.length]);

  const recenter = () => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    fitMapToPoints(map, waypoints);
  };

  const directionsHref = nextTarget
    ? `https://www.google.com/maps/dir/?api=1&destination=${nextTarget.lat},${nextTarget.lng}&travelmode=driving`
    : null;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
      <div
        ref={containerRef}
        className={className}
        aria-label="Road route to the next pickup and customer drop-off"
      />

      <div className="pointer-events-none absolute left-2 top-2 z-[500] flex flex-wrap gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/95 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-slate-700 shadow-sm backdrop-blur">
          <span className="zingo-live-pulse text-emerald-500" aria-hidden="true" />
          Live route
        </span>
        {routeState && (
          <>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/85 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm">
              <Route size={10} aria-hidden="true" />
              {routeState.etaMin} min · {formatNumber(routeState.distanceKm)} km
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-wide shadow-sm ${
                routeState.source === "osrm"
                  ? "bg-emerald-600 text-white"
                  : "bg-amber-500 text-white"
              }`}
            >
              {routeLoading
                ? "Routing…"
                : routeState.source === "osrm"
                  ? "OSRM road route"
                  : "Approx route"}
            </span>
          </>
        )}
      </div>

      <div className="pointer-events-none absolute bottom-2 right-2 z-[500] flex flex-col items-end gap-1.5">
        {directionsHref && (
          <a
            href={directionsHref}
            target="_blank"
            rel="noreferrer"
            className="pointer-events-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-2 text-xs font-bold text-white shadow-md transition hover:bg-brand-700 active:scale-[0.98]"
          >
            <Navigation size={14} aria-hidden="true" />
            Navigate{nextLabel ? ` to ${nextLabel}` : ""}
          </a>
        )}
        <button
          type="button"
          onClick={recenter}
          className="pointer-events-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-md transition hover:bg-slate-50 active:scale-[0.98]"
        >
          <Crosshair size={14} aria-hidden="true" />
          Re-center
        </button>
      </div>
    </div>
  );
}
