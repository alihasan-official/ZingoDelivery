"use client";

import L from "leaflet";
import { LocateFixed } from "lucide-react";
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
import { haversineKm } from "@/lib/delivery/geo";

const FOLLOW_THRESHOLD_KM = 0.15;

export type RiderMapStop = {
  key: string;
  label: string;
  kind: "origin" | "supplier" | "delivery";
  completed?: boolean;
  isNext?: boolean;
  point: MapPoint;
};

function createStopIcon(
  index: number,
  kind: RiderMapStop["kind"],
  completed = false,
  isNext = false,
): L.DivIcon {
  const tone = completed
    ? "#059669"
    : kind === "delivery"
      ? isNext
        ? "#dc2626"
        : "#111827"
      : kind === "origin"
        ? "#047857"
        : "#b45309";

  return L.divIcon({
    className: "zingo-marker",
    html: `<span style="display:flex;align-items:center;justify-content:center;width:${isNext ? 30 : 26}px;height:${isNext ? 30 : 26}px;border-radius:9999px;background:${tone};color:#fff;font:800 11px/1 system-ui;border:${isNext ? 3 : 2}px solid #fff;box-shadow:0 4px 10px rgba(15,23,42,.32)">${completed ? "✓" : index}</span>`,
    iconSize: isNext ? [30, 30] : [26, 26],
    iconAnchor: isNext ? [15, 15] : [13, 13],
  });
}

export default function RiderMiniMapInner({
  rider,
  customer,
  stops = [],
  route,
  routeFallback = false,
  follow = true,
  tall = false,
}: {
  rider: MapPoint;
  customer: MapPoint | null;
  stops?: RiderMapStop[];
  route: [number, number][] | null;
  routeFallback?: boolean;
  follow?: boolean;
  /** Taller canvas for the full Active Delivery screen. */
  tall?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const riderRef = useRef<L.Marker | null>(null);
  const customerRef = useRef<L.Marker | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const casingRef = useRef<L.Polyline | null>(null);
  const hasFitRef = useRef(false);
  const lastFollowRef = useRef<MapPoint | null>(null);
  const initialRiderRef = useRef(rider);
  const animationRef = useRef<number | null>(null);
  const currentRiderPosRef = useRef<MapPoint | null>(null);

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
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      riderRef.current = null;
      customerRef.current = null;
      stopsLayerRef.current = null;
      routeRef.current = null;
      casingRef.current = null;
    };
  }, []);

  // Stable stop signature: parent re-renders create a new stops array each
  // time, which would otherwise rebuild markers and cancel the rider
  // animation on every render. Only real stop changes rebuild markers.
  const stopsSignature = stops
    .map(
      (stop) =>
        `${stop.key}:${stop.point.lat},${stop.point.lng}:${stop.completed ? "1" : "0"}:${stop.isNext ? "1" : "0"}`,
    )
    .join("|");

  // Rider marker follows the live GPS fix and keeps itself in view.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (riderRef.current) {
      const startPos =
        currentRiderPosRef.current ?? { lat: rider.lat, lng: rider.lng };
      const endPos = { lat: rider.lat, lng: rider.lng };

      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }

      const startTime = performance.now();
      const duration = 800;
      const animate = (currentTime: number) => {
        const progress = Math.min((currentTime - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const currentLat =
          startPos.lat + (endPos.lat - startPos.lat) * eased;
        const currentLng =
          startPos.lng + (endPos.lng - startPos.lng) * eased;

        if (riderRef.current) {
          riderRef.current.setLatLng([currentLat, currentLng]);
          currentRiderPosRef.current = { lat: currentLat, lng: currentLng };
        }

        if (progress < 1) {
          animationRef.current = requestAnimationFrame(animate);
        } else {
          animationRef.current = null;
          currentRiderPosRef.current = endPos;
        }
      };

      animationRef.current = requestAnimationFrame(animate);
    } else {
      riderRef.current = L.marker([rider.lat, rider.lng], {
        icon: createRiderBikeIcon(),
        keyboard: false,
        zIndexOffset: 500,
      }).addTo(map);
      currentRiderPosRef.current = { lat: rider.lat, lng: rider.lng };
    }

    if (!hasFitRef.current) {
      hasFitRef.current = true;
      lastFollowRef.current = rider;
      fitMapToPoints(
        map,
        [rider, ...stops.map((stop) => stop.point), customer].filter(
          isValidPoint,
        ),
      );
      return;
    }

    if (!follow) {
      return;
    }

    const last = lastFollowRef.current;

    if (
      !last ||
      haversineKm(last.lat, last.lng, rider.lat, rider.lng) >
        FOLLOW_THRESHOLD_KM
    ) {
      lastFollowRef.current = rider;
      map.panTo([rider.lat, rider.lng], { animate: true, duration: 0.6 });
    }

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    };
  }, [rider, customer, stopsSignature, follow]);

  // Customer drop-off pin.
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
      marker.bindTooltip("Drop-off", { direction: "top", offset: [0, -38] });
      customerRef.current = marker;
    }
  }, [customer]);

  // Numbered pickup stops (origin + suppliers) in riding order.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!stopsLayerRef.current) {
      stopsLayerRef.current = L.layerGroup().addTo(map);
    }

    const layer = stopsLayerRef.current;
    layer.clearLayers();

    stops.forEach((stop, index) => {
      const marker = L.marker([stop.point.lat, stop.point.lng], {
        icon: createStopIcon(
          index + 1,
          stop.kind,
          stop.completed === true,
          stop.isNext === true,
        ),
        keyboard: false,
        zIndexOffset: 300,
      }).addTo(layer);
      marker.bindTooltip(
        `${index + 1}. ${stop.label}${stop.completed ? " (collected)" : ""}`,
        {
        direction: "top",
        offset: [0, -16],
      });
    });
  }, [stopsSignature]);

  // OSRM road route, with the straight-line fallback when routing fails.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!route || route.length < 2) {
      routeRef.current?.remove();
      routeRef.current = null;
      casingRef.current?.remove();
      casingRef.current = null;
      return;
    }

    const color = routeFallback ? "#f59e0b" : "#059669";
    const dashArray = routeFallback ? "6 8" : undefined;

    if (routeRef.current && casingRef.current) {
      routeRef.current.setLatLngs(route);
      casingRef.current.setLatLngs(route);
      routeRef.current.setStyle({ color, dashArray });
      return;
    }

    casingRef.current = L.polyline(route, {
      color: "#ffffff",
      weight: 8,
      opacity: 0.9,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);

    routeRef.current = L.polyline(route, {
      color,
      weight: 4,
      opacity: 0.95,
      dashArray,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);
  }, [route, routeFallback]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-line">
      <div
        ref={containerRef}
        className={`w-full bg-surface-2 ${tall ? "h-72 sm:h-80" : "h-48 sm:h-52"}`}
        aria-label="Mini map showing your live position, pickup stops, road route, and the drop-off point"
      />
      <span className="pointer-events-none absolute left-2 top-2 z-[500] inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 shadow-sm backdrop-blur">
        <span className="zingo-live-pulse text-emerald-500" aria-hidden="true" />
        Live GPS
      </span>
      <button
        type="button"
        onClick={() => {
          const map = mapRef.current;
          if (!map) {
            return;
          }

          lastFollowRef.current = rider;
          fitMapToPoints(
            map,
            [rider, ...stops.map((stop) => stop.point), customer].filter(
              isValidPoint,
            ),
          );
        }}
        className="absolute bottom-2 right-2 z-[500] inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/90 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 shadow-sm backdrop-blur transition hover:bg-white"
      >
        <LocateFixed size={12} aria-hidden="true" />
        Center
      </button>
    </div>
  );
}
