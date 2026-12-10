"use client";

import L from "leaflet";
import { useEffect, useRef } from "react";

export type MapPoint = { lat: number; lng: number };

const PIN_ICON = L.divIcon({
  className: "",
  html: `<svg width="30" height="40" viewBox="0 0 30 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M15 39s13-12.7 13-23A13 13 0 1 0 2 16c0 10.3 13 23 13 23Z" fill="#ea580c" stroke="#9a3412" stroke-width="1.5"/>
    <circle cx="15" cy="15.5" r="5" fill="white"/>
  </svg>`,
  iconSize: [30, 40],
  iconAnchor: [15, 38],
});

const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function LeafletPicker({
  hub,
  value,
  onChange,
}: {
  hub: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const hubRef = useRef(hub);

  useEffect(() => {
    onChangeRef.current = onChange;
    valueRef.current = value;
    hubRef.current = hub;
  }, [onChange, value, hub]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const map = L.map(container, {
      center: [hubRef.current.lat, hubRef.current.lng],
      zoom: 13,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: ATTRIBUTION,
    }).addTo(map);

    function placeMarker(point: MapPoint) {
      if (markerRef.current) {
        markerRef.current.setLatLng([point.lat, point.lng]);
        return;
      }

      const marker = L.marker([point.lat, point.lng], {
        draggable: true,
        icon: PIN_ICON,
        keyboard: false,
      }).addTo(map);

      marker.on("dragend", () => {
        const position = marker.getLatLng();
        onChangeRef.current({ lat: position.lat, lng: position.lng });
      });

      markerRef.current = marker;
    }

    map.on("click", (event: L.LeafletMouseEvent) => {
      const point = { lat: event.latlng.lat, lng: event.latlng.lng };
      placeMarker(point);
      onChangeRef.current(point);
    });

    if (valueRef.current) {
      placeMarker(valueRef.current);
    }

    mapRef.current = map;
    window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    if (markerRef.current) {
      markerRef.current.setLatLng([value.lat, value.lng]);
    } else {
      const marker = L.marker([value.lat, value.lng], {
        draggable: true,
        icon: PIN_ICON,
        keyboard: false,
      }).addTo(map);

      marker.on("dragend", () => {
        const position = marker.getLatLng();
        onChangeRef.current({ lat: position.lat, lng: position.lng });
      });

      markerRef.current = marker;
      map.setView(
        [value.lat, value.lng],
        Math.max(map.getZoom(), 14),
        { animate: true },
      );
    }
  }, [value]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    map.setView([hub.lat, hub.lng], map.getZoom(), { animate: true });
  }, [hub]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200">
      <div ref={containerRef} className="h-64 w-full bg-slate-100" />
      <p className="bg-white px-3 py-2 text-[11px] text-slate-500">
        Tap the map to pin your delivery point, or drag the orange pin.
      </p>
    </div>
  );
}
