"use client";

import L from "leaflet";
import { useEffect, useRef } from "react";

import {
  addChittagongBaseLayer,
  createCustomerPinIcon,
  createMap,
  createRiderBikeIcon,
  fitMapToPoints,
  isValidPoint,
  type MapPoint,
} from "@/components/map/mapConfig";

export default function RiderMiniMapInner({
  rider,
  customer,
}: {
  rider: MapPoint;
  customer: MapPoint | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const riderRef = useRef<L.Marker | null>(null);
  const customerRef = useRef<L.Marker | null>(null);
  const lineRef = useRef<L.Polyline | null>(null);
  const hasFitRef = useRef(false);
  const initialRiderRef = useRef(rider);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const map = createMap(container, initialRiderRef.current);
    map.zoomControl.remove();
    addChittagongBaseLayer(map);
    mapRef.current = map;

    const timer = window.setTimeout(() => map.invalidateSize(), 140);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      riderRef.current = null;
      customerRef.current = null;
      lineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (riderRef.current) {
      riderRef.current.setLatLng([rider.lat, rider.lng]);
    } else {
      riderRef.current = L.marker([rider.lat, rider.lng], {
        icon: createRiderBikeIcon(),
        keyboard: false,
        zIndexOffset: 500,
      }).addTo(map);
    }

    if (!hasFitRef.current) {
      hasFitRef.current = true;
      fitMapToPoints(map, [rider, customer].filter(isValidPoint));
    }
  }, [rider, customer]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!customer) {
      customerRef.current?.remove();
      customerRef.current = null;
      lineRef.current?.remove();
      lineRef.current = null;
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
      marker.bindTooltip("Drop-off", { direction: "top", offset: [0, -38] });
      customerRef.current = marker;
    }

    const line: [number, number][] = [
      [rider.lat, rider.lng],
      [customer.lat, customer.lng],
    ];

    if (lineRef.current) {
      lineRef.current.setLatLngs(line);
    } else {
      lineRef.current = L.polyline(line, {
        color: "#0d9488",
        weight: 4,
        opacity: 0.75,
        dashArray: "5 7",
        lineCap: "round",
      }).addTo(map);
    }
  }, [rider, customer]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200">
      <div
        ref={containerRef}
        className="h-40 w-full bg-slate-100"
        aria-label="Mini map showing your live position and the drop-off point"
      />
      <span className="pointer-events-none absolute left-2 top-2 z-[500] inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 shadow-sm backdrop-blur">
        <span className="zingo-live-pulse text-emerald-500" aria-hidden="true" />
        Live GPS
      </span>
    </div>
  );
}
