"use client";

import L from "leaflet";
import { LocateFixed } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";

import {
  addChittagongBaseLayer,
  createCustomerPinIcon,
  createHubPinIcon,
  createMap,
  createRiderBikeIcon,
  fitMapToPoints,
  isValidPoint,
  type MapPoint,
} from "@/components/map/mapConfig";

export type LiveTrackingMapInnerProps = {
  hub: MapPoint;
  customer: MapPoint | null;
  rider: MapPoint | null;
  riderStale: boolean;
  route: [number, number][] | null;
  routeFallback: boolean;
};

type MapData = {
  hub: MapPoint;
  customer: MapPoint | null;
  rider: MapPoint | null;
  route: [number, number][] | null;
};

export default function LiveTrackingMapInner({
  hub,
  customer,
  rider,
  riderStale,
  route,
  routeFallback,
}: LiveTrackingMapInnerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const hubRef = useRef<L.Marker | null>(null);
  const customerRef = useRef<L.Marker | null>(null);
  const riderRef = useRef<L.Marker | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const routeCasingRef = useRef<L.Polyline | null>(null);
  const hasFitRef = useRef(false);
  const initialHubRef = useRef(hub);
  const dataRef = useRef<MapData>({ hub, customer, rider, route });

  useEffect(() => {
    dataRef.current = { hub, customer, rider, route };
  }, [hub, customer, rider, route]);

  const recenter = useCallback(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const data = dataRef.current;
    fitMapToPoints(
      map,
      [data.hub, data.customer, data.rider].filter(isValidPoint),
    );
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const map = createMap(container, initialHubRef.current);
    map.zoomControl.setPosition("topright");
    addChittagongBaseLayer(map);
    mapRef.current = map;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
      recenter();
    }, 150);

    const onResize = () => map.invalidateSize();
    window.addEventListener("resize", onResize);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      map.remove();
      mapRef.current = null;
      hubRef.current = null;
      customerRef.current = null;
      riderRef.current = null;
      routeRef.current = null;
      routeCasingRef.current = null;
    };
  }, [recenter]);

  // Hub marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (hubRef.current) {
      hubRef.current.setLatLng([hub.lat, hub.lng]);
      return;
    }

    const marker = L.marker([hub.lat, hub.lng], {
      icon: createHubPinIcon(),
      keyboard: false,
      zIndexOffset: -100,
    }).addTo(map);
    marker.bindTooltip("Zingo hub", { direction: "top", offset: [0, -14] });
    hubRef.current = marker;
  }, [hub]);

  // Customer destination marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!customer) {
      customerRef.current?.remove();
      customerRef.current = null;
      return;
    }

    if (customerRef.current) {
      customerRef.current.setLatLng([customer.lat, customer.lng]);
    } else {
      const marker = L.marker([customer.lat, customer.lng], {
        icon: createCustomerPinIcon(),
        keyboard: false,
        zIndexOffset: 400,
      }).addTo(map);
      marker.bindTooltip("Your delivery point", {
        direction: "top",
        offset: [0, -38],
      });
      customerRef.current = marker;
    }

    if (!hasFitRef.current) {
      hasFitRef.current = true;
      const current = dataRef.current;
      fitMapToPoints(
        map,
        [current.hub, customer, current.rider].filter(isValidPoint),
      );
    }
  }, [customer]);

  // Rider marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!rider) {
      riderRef.current?.remove();
      riderRef.current = null;
      return;
    }

    const className = `zingo-marker${riderStale ? " zingo-marker-stale" : ""}`;

    if (riderRef.current) {
      riderRef.current.setLatLng([rider.lat, rider.lng]);
      riderRef.current.setIcon(createRiderBikeIcon());
      riderRef.current.getElement()?.classList.toggle(
        "zingo-marker-stale",
        riderStale,
      );
    } else {
      const marker = L.marker([rider.lat, rider.lng], {
        icon: createRiderBikeIcon(),
        keyboard: false,
        zIndexOffset: 600,
      }).addTo(map);
      marker.bindTooltip("Rider", { direction: "top", offset: [0, -20] });
      marker.getElement()?.setAttribute("data-marker", className);
      marker.getElement()?.classList.toggle("zingo-marker-stale", riderStale);
      riderRef.current = marker;
    }
  }, [rider, riderStale]);

  // OSRM route (or straight-line fallback).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!route || route.length < 2) {
      routeRef.current?.remove();
      routeRef.current = null;
      routeCasingRef.current?.remove();
      routeCasingRef.current = null;
      return;
    }

    if (routeRef.current && routeCasingRef.current) {
      routeRef.current.setLatLngs(route);
      routeCasingRef.current.setLatLngs(route);
      routeRef.current.setStyle({
        color: routeFallback ? "#94a3b8" : "#0d9488",
        dashArray: routeFallback ? "6 8" : undefined,
      });
      return;
    }

    const casing = L.polyline(route, {
      color: "#ffffff",
      weight: 9,
      opacity: 0.9,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);
    routeCasingRef.current = casing;

    const line = L.polyline(route, {
      color: routeFallback ? "#94a3b8" : "#0d9488",
      weight: 5,
      opacity: 0.9,
      dashArray: routeFallback ? "6 8" : undefined,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);
    routeRef.current = line;
  }, [route, routeFallback]);

  return (
    <div className="relative">
      <div
        ref={containerRef}
        className="h-56 w-full overflow-hidden rounded-2xl bg-slate-100 sm:h-64"
      />

      <div className="pointer-events-none absolute left-2 top-2 z-[500] inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700 shadow-sm backdrop-blur">
        <span className="zingo-live-pulse text-emerald-500" aria-hidden="true" />
        Live
      </div>

      <button
        type="button"
        onClick={recenter}
        className="absolute bottom-2 right-2 z-[500] inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2 text-[11px] font-bold text-slate-700 shadow-sm backdrop-blur hover:bg-white"
      >
        <LocateFixed size={13} aria-hidden="true" />
        Recenter
      </button>
    </div>
  );
}
