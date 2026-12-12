"use client";

import L from "leaflet";
import {
  ChevronDown,
  LocateFixed,
  MapPin,
  Search,
  X,
  CheckCircle2,
  Plus,
  Minus,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  CHITTAGONG_AREAS,
  CHITTAGONG_CENTER,
  CHITTAGONG_SEARCH_VIEWBOX,
  addChittagongBaseLayer,
  createCustomerPinIcon,
  createHubPinIcon,
  createMap,
  type MapPoint,
} from "@/components/map/mapConfig";
import type { ZoneRow } from "@/types/database";

type NominatimResult = {
  display_name: string;
  lat: string;
  lon: string;
};

function parseResults(value: unknown): NominatimResult[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const results: NominatimResult[] = [];

  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }

    const record = entry as Record<string, unknown>;
    const displayName = record.display_name;
    const lat = record.lat;
    const lon = record.lon;

    if (
      typeof displayName !== "string" ||
      typeof lat !== "string" ||
      typeof lon !== "string"
    ) {
      continue;
    }

    const parsedLat = Number(lat);
    const parsedLng = Number(lon);

    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      continue;
    }

    results.push({
      display_name: displayName,
      lat,
      lon,
    });
  }

  return results;
}

export default function CheckoutDeliveryLocationPicker({
  zone,
  selectedPoint,
  onLocationChange,
  collapsed,
  onToggle,
}: {
  zone: ZoneRow | null;
  selectedPoint: MapPoint | null;
  onLocationChange: (point: MapPoint | null) => void;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const hubMarkerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onLocationChange);
  const valueRef = useRef(selectedPoint);
  const hubRef = useRef(
    zone
      ? { lat: Number(zone.hub_lat), lng: Number(zone.hub_lng) }
      : CHITTAGONG_CENTER
  );
  const searchAbortRef = useRef<AbortController | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const isResizingRef = useRef(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [internalPoint, setInternalPoint] = useState<MapPoint | null>(
    selectedPoint ?? null
  );

  // Keep refs in sync with props
  useEffect(() => {
    onChangeRef.current = onLocationChange;
    valueRef.current = selectedPoint;
    hubRef.current = zone
      ? { lat: Number(zone.hub_lat), lng: Number(zone.hub_lng) }
      : CHITTAGONG_CENTER;
  }, [onLocationChange, selectedPoint, zone]);

  const commitPoint = useCallback((point: MapPoint, pan: boolean) => {
    onChangeRef.current(point);
    setInternalPoint(point);

    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (pan && !map.getBounds().pad(-0.08).contains([point.lat, point.lng])) {
      map.setView([point.lat, point.lng], Math.max(map.getZoom(), 14), {
        animate: true,
      });
    }
  }, []);

  // Create the map once when the panel is expanded
  useEffect(() => {
    if (collapsed) {
      return;
    }

    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const initial = valueRef.current ?? hubRef.current ?? CHITTAGONG_CENTER;
    const map = createMap(container, initial);
    addChittagongBaseLayer(map);

    // Remove default Leaflet zoom control; we render custom compact controls
    map.zoomControl.remove();

    const hubMarker = L.marker([hubRef.current.lat, hubRef.current.lng], {
      icon: createHubPinIcon(),
      keyboard: false,
      zIndexOffset: -100,
    }).addTo(map);
    hubMarker.bindTooltip("Zingo hub", { direction: "top", offset: [0, -14] });
    hubMarkerRef.current = hubMarker;

    map.on("click", (event: L.LeafletMouseEvent) => {
      commitPoint(
        { lat: event.latlng.lat, lng: event.latlng.lng },
        false
      );
    });

    mapRef.current = map;

    const timer = window.setTimeout(() => map.invalidateSize(), 50);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      pinRef.current = null;
      hubMarkerRef.current = null;
    };
  }, [collapsed, commitPoint]);

  // Re-measure Leaflet when the panel opens or its container resizes,
  // so tiles and controls fit the available width instead of being cropped.
  useEffect(() => {
    if (collapsed) {
      return;
    }

    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !container) {
      return;
    }

    const update = () => {
      if (isResizingRef.current) {
        return;
      }
      isResizingRef.current = true;
      map.invalidateSize();
      setTimeout(() => {
        isResizingRef.current = false;
      }, 100);
    };

    const initialTimer = window.setTimeout(update, 50);

    const observer = new ResizeObserver(update);
    observer.observe(container);
    resizeObserverRef.current = observer;

    return () => {
      window.clearTimeout(initialTimer);
      observer.disconnect();
      resizeObserverRef.current = null;
    };
  }, [collapsed]);

  // Keep the draggable customer pin in sync with the selected value
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!selectedPoint) {
      pinRef.current?.remove();
      pinRef.current = null;
      setInternalPoint(null);
      return;
    }

    if (pinRef.current) {
      pinRef.current.setLatLng([selectedPoint.lat, selectedPoint.lng]);
      if (
        !map.getBounds().pad(-0.08).contains([
          selectedPoint.lat,
          selectedPoint.lng,
        ])
      ) {
        map.setView([selectedPoint.lat, selectedPoint.lng], Math.max(map.getZoom(), 14), {
          animate: true,
        });
      }
      return;
    }

    const marker = L.marker([selectedPoint.lat, selectedPoint.lng], {
      draggable: true,
      icon: createCustomerPinIcon(),
      keyboard: false,
      zIndexOffset: 500,
    }).addTo(map);

    marker.on("dragend", () => {
      const position = marker.getLatLng();
      commitPoint({ lat: position.lat, lng: position.lng }, false);
    });

    pinRef.current = marker;
  }, [selectedPoint, collapsed, commitPoint]);

  // Keep hub marker aligned with zone
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (hubMarkerRef.current) {
      hubMarkerRef.current.setLatLng([
        hubRef.current.lat,
        hubRef.current.lng,
      ]);
    }
  }, [zone, collapsed]);

  async function runSearch() {
    const trimmed = query.trim();

    if (trimmed.length < 2) {
      setSearchError("Type at least 2 characters to search Chittagong.");
      setResults([]);
      setResultsOpen(false);
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearchError(null);

    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("q", trimmed);
      url.searchParams.set("viewbox", CHITTAGONG_SEARCH_VIEWBOX);
      url.searchParams.set("bounded", "1");
      url.searchParams.set("countrycodes", "bd");
      url.searchParams.set("limit", "6");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("accept-language", "en");

      const response = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        throw new Error("Search unavailable");
      }

      const parsed = parseResults(await response.json());
      setResults(parsed);
      setResultsOpen(true);

      if (parsed.length === 0) {
        setSearchError("No place found inside Chittagong. Try a nearby landmark.");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }

      setSearchError("Search is unavailable right now. Pin the map instead.");
      setResults([]);
      setResultsOpen(false);
    } finally {
    }
  }

  function chooseResult(result: NominatimResult) {
    const point = { lat: Number(result.lat), lng: Number(result.lon) };

    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
      return;
    }

    commitPoint(point, true);
    setQuery(result.display_name);
    setResults([]);
    setResultsOpen(false);
    setSearchError(null);
  }

  function chooseArea(point: MapPoint) {
    commitPoint(point, true);
    setGeoError(null);
  }

  function useCurrentLocation() {
    setGeoError(null);

    if (!navigator.geolocation) {
      setGeoError(
        "This browser cannot read your location. Pin the map instead."
      );
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        commitPoint(
          {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
          true
        );
        setLocating(false);
      },
      () => {
        setGeoError(
          "Location permission was denied. Pin your address on the map instead."
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  const clearPin = () => {
    onLocationChange(null);
    setInternalPoint(null);
    setGeoError(null);
  };

  const isSelectedArea = (
    area: { name: string; lat: number; lng: number }
  ) => {
    if (!internalPoint) return false;
    return (
      Math.abs(internalPoint.lat - area.lat) < 0.001 &&
      Math.abs(internalPoint.lng - area.lng) < 0.001
    );
  };

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden">
      {/* Location picker heading */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-controls="checkout-delivery-location-picker"
        className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-left transition hover:bg-surface-2"
      >
        <MapPin
          size={16}
          className="shrink-0 text-brand-600 dark:text-brand-400"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-content">
            Pin delivery location *
          </span>
          <span className="block text-[11px] text-muted">
            Required so the rider can find your exact spot.
          </span>
        </div>
        <ChevronDown
          size={16}
          className={`shrink-0 text-subtle transition-transform ${!collapsed ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {!collapsed && (
        <div id="checkout-delivery-location-picker" className="mt-3 space-y-3">
          {/* Search input */}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void runSearch();
            }}
            className="flex flex-col gap-2"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search area, road or landmark in Chittagong"
                className="w-full min-w-0 h-14 rounded-2xl border border-line bg-surface px-4 pl-10 pr-9 text-base text-content placeholder:text-subtle focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 outline-none"
                aria-label="Search area, road or landmark in Chittagong"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setResults([]);
                    setResultsOpen(false);
                    setSearchError(null);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-subtle transition hover:bg-surface-2"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </form>

          {/* Search results dropdown */}
          {resultsOpen && results.length > 0 && (
            <div className="absolute z-[50] mt-1 w-full overflow-hidden rounded-xl border border-line bg-surface shadow-lift">
              <ul className="max-h-48 divide-y divide-line overflow-auto">
                {results.map((result, index) => (
                  <li key={`${result.lat}-${result.lon}-${index}`}>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => chooseResult(result)}
                      className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm text-content transition hover:bg-brand-50 dark:hover:bg-brand-950/50"
                    >
                      <MapPin
                        size={14}
                        className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
                        aria-hidden="true"
                      />
                      <span className="min-w-0">{result.display_name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {searchError && (
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              {searchError}
            </p>
          )}

          {/* Area chips - horizontally scrolling */}
          <div className="hide-scrollbar flex gap-2 overflow-x-auto pb-1">
            {CHITTAGONG_AREAS.map((area) => (
              <button
                key={area.name}
                type="button"
                onClick={() => chooseArea(area)}
                className={`shrink-0 min-h-[42px] rounded-full border px-3 py-1.5 text-[13px] font-medium transition ${
                  isSelectedArea(area)
                    ? "border-brand-200 bg-brand-50 text-brand-700"
                    : "border-line bg-surface text-muted"
                }`}
              >
                {area.name}
              </button>
            ))}
          </div>

          {/* Map container */}
          <div className="relative max-w-full min-w-0 h-[240px] rounded-xl overflow-hidden relative z-0 bg-surface-2 sm:h-[320px]">
            {/* GPS button - top right inside map */}
            <button
              type="button"
              onClick={useCurrentLocation}
              disabled={locating}
              aria-label="Use My GPS"
              className="absolute right-3 top-3 z-[550] flex items-center gap-2 min-h-[46px] rounded-full border border-brand-200 bg-white px-3 py-1.5 text-xs font-bold text-brand-700 shadow-md backdrop-blur transition hover:bg-brand-100 disabled:opacity-60 dark:border-[#263B32] dark:bg-[#101C17] dark:text-[#009B70] dark:hover:bg-[#1a2e27]"
            >
              <LocateFixed size={14} aria-hidden="true" />
              <span>{locating ? "Locating…" : "Use My GPS"}</span>
            </button>

            <div
              ref={containerRef}
              className="w-full h-full"
            />

            {/* Custom zoom controls - left side inside map */}
            <div className="absolute left-3 top-1/2 -translate-y-1/2 z-[500] flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => mapRef.current?.zoomIn()}
                aria-label="Zoom in"
                className="flex items-center justify-center w-11 h-11 rounded-full bg-white border border-line shadow-sm"
              >
                <Plus size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => mapRef.current?.zoomOut()}
                aria-label="Zoom out"
                className="flex items-center justify-center w-11 h-11 rounded-full bg-white border border-line shadow-sm"
              >
                <Minus size={14} aria-hidden="true" />
              </button>
            </div>

            {/* City label */}
            <div className="pointer-events-none absolute left-2 top-2 z-[500] rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-muted shadow-sm">
              Chittagong City
            </div>

            {/* Map instruction overlay */}
            <div className="pointer-events-none absolute inset-x-2 bottom-2 z-[500] truncate rounded-xl px-3 py-1.5 text-[11px] font-medium text-muted shadow-sm">
              Tap map or drag pin to set delivery point.
            </div>
          </div>

          {geoError && (
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400 text-center px-2">
              {geoError}
            </p>
          )}

          {/* Location selection status */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-line bg-surface-2">
            {selectedPoint ? (
              <>
                <CheckCircle2
                  size={14}
                  className="shrink-0 text-brand-600 dark:text-brand-400"
                  aria-hidden="true"
                />
                <span className="text-sm font-medium text-content">
                  Delivery location selected
                </span>
                <button
                  type="button"
                  onClick={clearPin}
                  className="ml-auto shrink-0 text-[11px] font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300"
                >
                  Clear
                </button>
              </>
            ) : (
              <>
                <MapPin
                  size={14}
                  className="shrink-0 text-muted"
                  aria-hidden="true"
                />
                <span className="text-sm text-muted">
                  No pin selected — tap the map or use GPS.
                </span>
              </>
            )}
          </div>

          {/* Collapse control */}
          <button
            type="button"
            onClick={onToggle}
            className="flex items-center justify-between w-full px-4 py-2 text-sm font-medium text-brand-600 dark:text-brand-400"
          >
            <span>Hide map</span>
            <ChevronDown size={14} className="rotate-180" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
