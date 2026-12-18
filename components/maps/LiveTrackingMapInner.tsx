"use client";

import L from "leaflet";
import { LocateFixed } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";

import {
  addChittagongBaseLayer,
  createCustomerPinIcon,
  createOriginPinIcon,
  createMap,
  createRiderBikeIcon,
  fitMapToPoints,
  isValidPoint,
  type MapPoint,
} from "@/components/map/mapConfig";

export type LiveTrackingMapInnerProps = {
  origin: MapPoint;
  customer: MapPoint | null;
  rider: MapPoint | null;
  riderStale: boolean;
  route: [number, number][] | null;
  routeFallback: boolean;
  /** Height / rounding classes for the Leaflet surface. */
  mapClassName?: string;
  /** Position classes for the floating re-center pill. */
  recenterClassName?: string;
  /** Show the small "Live" pill (disabled when a parent renders its own). */
  showLiveBadge?: boolean;
};

type MapData = {
  origin: MapPoint;
  customer: MapPoint | null;
  rider: MapPoint | null;
  route: [number, number][] | null;
};

export default function LiveTrackingMapInner({
  origin,
  customer,
  rider,
  riderStale,
  route,
  routeFallback,
  mapClassName = "h-56 w-full overflow-hidden rounded-2xl bg-surface-2 sm:h-64",
  recenterClassName = "bottom-2 right-2",
  showLiveBadge = true,
}: LiveTrackingMapInnerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const originRef = useRef<L.Marker | null>(null);
  const customerRef = useRef<L.Marker | null>(null);
  const riderRef = useRef<L.Marker | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const routeCasingRef = useRef<L.Polyline | null>(null);
  const hasFitRef = useRef(false);
  const initialOriginRef = useRef(origin);
  const dataRef = useRef<MapData>({ origin, customer, rider, route });
  const animationRef = useRef<number | null>(null);
  const currentRiderPosRef = useRef<MapPoint | null>(null);

  useEffect(() => {
    dataRef.current = { origin, customer, rider, route };
  }, [origin, customer, rider, route]);

  const recenter = useCallback(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const data = dataRef.current;
    fitMapToPoints(
      map,
      [data.origin, data.customer, data.rider].filter(isValidPoint),
    );
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const map = createMap(container, initialOriginRef.current);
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
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      originRef.current = null;
      customerRef.current = null;
      riderRef.current = null;
      routeRef.current = null;
      routeCasingRef.current = null;
    };
  }, [recenter]);

  // Origin marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (originRef.current) {
      originRef.current.setLatLng([origin.lat, origin.lng]);
      return;
    }

    const marker = L.marker([origin.lat, origin.lng], {
      icon: createOriginPinIcon(),
      keyboard: false,
      zIndexOffset: -100,
    }).addTo(map);
    marker.bindTooltip("Zingo origin", { direction: "top", offset: [0, -14] });
    originRef.current = marker;
  }, [origin]);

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
        [current.origin, customer, current.rider].filter(isValidPoint),
      );
    }
  }, [customer]);

  // Rider marker with smooth animation.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!rider) {
      riderRef.current?.remove();
      riderRef.current = null;
      currentRiderPosRef.current = null;
      // Cancel any ongoing animation
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
      return;
    }

    if (riderRef.current) {
      // Animate marker movement smoothly.
      const startPos = currentRiderPosRef.current || {
        lat: rider.lat,
        lng: rider.lng,
      };
      const endPos = { lat: rider.lat, lng: rider.lng };

      riderRef.current
        .getElement()
        ?.classList.toggle("zingo-marker-stale", riderStale);

      // Do not recreate the marker icon or restart the animation when only
      // the stale flag changed or the rider is stationary.
      const unchanged =
        Math.abs(startPos.lat - endPos.lat) < 1e-7 &&
        Math.abs(startPos.lng - endPos.lng) < 1e-7;

      if (unchanged) {
        riderRef.current.setLatLng([endPos.lat, endPos.lng]);
        currentRiderPosRef.current = endPos;
        return;
      }

      // Cancel any existing animation.
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }

      const startTime = performance.now();
      const duration = 800; // 800ms animation duration

      const animate = (currentTime: number) => {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);

        // Easing function for smooth movement.
        const easeOutCubic = 1 - Math.pow(1 - progress, 3);

        const currentLat =
          startPos.lat + (endPos.lat - startPos.lat) * easeOutCubic;
        const currentLng =
          startPos.lng + (endPos.lng - startPos.lng) * easeOutCubic;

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
      const marker = L.marker([rider.lat, rider.lng], {
        icon: createRiderBikeIcon(),
        keyboard: false,
        zIndexOffset: 600,
      }).addTo(map);
      marker.bindTooltip("Rider", { direction: "top", offset: [0, -20] });
      marker.getElement()?.classList.toggle("zingo-marker-stale", riderStale);
      riderRef.current = marker;
      currentRiderPosRef.current = { lat: rider.lat, lng: rider.lng };
    }

    // Cleanup animation on unmount
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    };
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
        color: routeFallback ? "#f59e0b" : "#059669",
        dashArray: routeFallback ? "6 8" : undefined,
      });
      return;
    }

    const casing = L.polyline(route, {
      color: "#ffffff",
      weight: 10,
      opacity: 0.95,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);
    routeCasingRef.current = casing;

    const line = L.polyline(route, {
      color: routeFallback ? "#f59e0b" : "#059669",
      weight: 5,
      opacity: 0.95,
      dashArray: routeFallback ? "6 8" : undefined,
      lineCap: "round",
      lineJoin: "round",
      className: "zingo-route-line",
    }).addTo(map);
    routeRef.current = line;
  }, [route, routeFallback]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className={mapClassName} />

      {showLiveBadge && (
        <div className="glass pointer-events-none absolute left-2 top-2 z-[500] inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-brand-700 shadow-sm dark:text-brand-300">
          <span
            className="zingo-live-pulse text-brand-500"
            aria-hidden="true"
          />
          Live
        </div>
      )}

      <button
        type="button"
        onClick={recenter}
        className={`absolute z-[500] inline-flex items-center gap-1 rounded-full border border-line bg-surface/95 px-3 py-2 text-[11px] font-bold text-muted shadow-md backdrop-blur transition hover:text-brand-700 dark:hover:text-brand-300 ${recenterClassName}`}
      >
        <LocateFixed size={13} aria-hidden="true" />
        Re-center
      </button>
    </div>
  );
}
