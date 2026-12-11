"use client";

import L from "leaflet";
import {
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Search,
  X,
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

export type { MapPoint };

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

export default function ChittagongMapPicker({
  hub,
  value,
  onChange,
  onAddressSelect,
  onLocatingChange,
}: {
  hub: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint | null) => void;
  onAddressSelect?: (label: string) => void;
  onLocatingChange?: (locating: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const hubMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const onChangeRef = useRef(onChange);
  const onAddressRef = useRef(onAddressSelect);
  const onLocatingRef = useRef(onLocatingChange);
  const valueRef = useRef(value);
  const hubRef = useRef(hub);
  const searchAbortRef = useRef<AbortController | null>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
    onAddressRef.current = onAddressSelect;
    onLocatingRef.current = onLocatingChange;
    valueRef.current = value;
    hubRef.current = hub;
  }, [onChange, onAddressSelect, onLocatingChange, value, hub]);

  const setLocatingState = useCallback((next: boolean) => {
    setLocating(next);
    onLocatingRef.current?.(next);
  }, []);

  const commitPoint = useCallback((point: MapPoint, pan: boolean) => {
    onChangeRef.current(point);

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

  // Create the map once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const initial = valueRef.current ?? hubRef.current ?? CHITTAGONG_CENTER;
    const map = createMap(container, initial);
    addChittagongBaseLayer(map);

    const hubMarker = L.marker([hubRef.current.lat, hubRef.current.lng], {
      icon: createHubPinIcon(),
      keyboard: false,
      zIndexOffset: -100,
    }).addTo(map);
    hubMarker.bindTooltip("Zingo hub", { direction: "top", offset: [0, -14] });
    hubMarkerRef.current = hubMarker;

    map.on("click", (event: L.LeafletMouseEvent) => {
      commitPoint({ lat: event.latlng.lat, lng: event.latlng.lng }, false);
    });

    mapRef.current = map;
    const timer = window.setTimeout(() => map.invalidateSize(), 140);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      pinRef.current = null;
      hubMarkerRef.current = null;
    };
  }, [commitPoint]);

  // Keep the draggable customer pin in sync with the selected value.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!value) {
      pinRef.current?.remove();
      pinRef.current = null;
      return;
    }

    if (pinRef.current) {
      pinRef.current.setLatLng([value.lat, value.lng]);
      if (!map.getBounds().pad(-0.08).contains([value.lat, value.lng])) {
        map.setView([value.lat, value.lng], Math.max(map.getZoom(), 14), {
          animate: true,
        });
      }
      return;
    }

    const marker = L.marker([value.lat, value.lng], {
      draggable: true,
      icon: createCustomerPinIcon(),
      keyboard: false,
      zIndexOffset: 500,
    }).addTo(map);

    marker.on("dragend", () => {
      const position = marker.getLatLng();
      onChangeRef.current({ lat: position.lat, lng: position.lng });
    });

    pinRef.current = marker;
  }, [value]);

  // Keep the hub marker aligned with the selected delivery zone.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (hubMarkerRef.current) {
      hubMarkerRef.current.setLatLng([hub.lat, hub.lng]);
    }
  }, [hub]);

  // Show the GPS accuracy radius around the pin so precision is visible.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    accuracyCircleRef.current?.remove();
    accuracyCircleRef.current = null;

    if (value && accuracy && accuracy > 0) {
      accuracyCircleRef.current = L.circle([value.lat, value.lng], {
        radius: accuracy,
        color: "#059669",
        weight: 1,
        fillOpacity: 0.08,
      }).addTo(map);
    }
  }, [value, accuracy]);

  const toggleExpanded = useCallback(() => {
    setExpanded((current) => !current);
    window.setTimeout(() => mapRef.current?.invalidateSize(), 80);
  }, []);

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

    setSearching(true);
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
      setSearching(false);
    }
  }

  function chooseResult(result: NominatimResult) {
    const point = { lat: Number(result.lat), lng: Number(result.lon) };

    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
      return;
    }

    commitPoint(point, true);
    setAccuracy(null);
    setQuery(result.display_name);
    setResults([]);
    setResultsOpen(false);
    setSearchError(null);
    onAddressRef.current?.(result.display_name.slice(0, 480));
  }

  function chooseArea(point: MapPoint) {
    commitPoint(point, true);
    setAccuracy(null);
    setGeoError(null);
  }

  function useCurrentLocation() {
    setGeoError(null);

    if (!navigator.geolocation) {
      setGeoError("This browser cannot read your location. Pin the map instead.");
      return;
    }

    setLocatingState(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        commitPoint(
          {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
          true,
        );
        setAccuracy(
          position.coords.accuracy > 0 ? position.coords.accuracy : null,
        );
        setLocatingState(false);
      },
      () => {
        setGeoError(
          "Location permission was denied. Pin your address on the map instead.",
        );
        setLocatingState(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  const clearPin = () => {
    onChangeRef.current(null);
    setAccuracy(null);
    setGeoError(null);
  };

  return (
    <div className="relative">
      <div className="card-flat overflow-hidden">
        <div className="relative rounded-t-2xl border-b border-line p-2">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void runSearch();
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search area, road or landmark in Chittagong"
                className="field-compact pl-9 pr-8"
                aria-label="Search for a location in Chittagong"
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
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-subtle transition hover:bg-surface-2 hover:text-content"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={searching}
              className="btn btn-sm btn-dark min-h-11 shrink-0 px-3"
            >
              {searching ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Search size={14} aria-hidden="true" />
              )}
              <span className="hidden min-[380px]:inline">Search</span>
            </button>
            <button
              type="button"
              onClick={useCurrentLocation}
              disabled={locating}
              aria-label="Use my GPS location"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-3 text-[11px] font-bold text-brand-700 transition hover:bg-brand-100 disabled:opacity-60 dark:border-brand-900 dark:bg-brand-950/80 dark:text-brand-300 dark:hover:bg-brand-950"
            >
              {locating ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <LocateFixed size={14} aria-hidden="true" />
              )}
              <span className="hidden min-[380px]:inline">
                {locating ? "Locating" : "GPS"}
              </span>
            </button>
          </form>

          {resultsOpen && results.length > 0 && (
            <div className="absolute inset-x-2 top-full z-[1200] mt-1 overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
              <ul className="max-h-56 divide-y divide-line overflow-auto">
                {results.map((result, index) => (
                  <li key={`${result.lat}-${result.lon}-${index}`}>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => chooseResult(result)}
                      className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-xs text-muted transition hover:bg-brand-50 dark:hover:bg-brand-950/50"
                    >
                      <MapPin
                        size={14}
                        className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="line-clamp-2 font-semibold text-content">
                          {result.display_name}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {searchError && (
            <p className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
              {searchError}
            </p>
          )}

          <div className="mt-1.5 flex items-center gap-1.5">
            <div className="hide-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
              {CHITTAGONG_AREAS.map((area) => (
                <button
                  key={area.name}
                  type="button"
                  onClick={() => chooseArea(area)}
                  className="chip min-h-9 shrink-0 touch-manipulation px-2.5 py-1.5 text-[11px]"
                >
                  {area.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleExpanded}
              aria-expanded={expanded}
              aria-label={expanded ? "Shrink map" : "Expand map"}
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-[11px] font-bold text-muted transition hover:border-brand-300 hover:text-brand-700 dark:hover:border-brand-700 dark:hover:text-brand-300"
            >
              {expanded ? (
                <Minimize2 size={12} aria-hidden="true" />
              ) : (
                <Maximize2 size={12} aria-hidden="true" />
              )}
              {expanded ? "Shrink" : "Expand"}
            </button>
          </div>
        </div>

        <div className="relative">
          <div
            ref={containerRef}
            className={`w-full overflow-hidden bg-surface-2 transition-[height] duration-200 ${
              expanded ? "h-[55dvh] min-h-[280px]" : "h-[220px] sm:h-[260px]"
            }`}
          />

          <div className="glass pointer-events-none absolute left-2 top-2 z-[500] rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-muted shadow-sm">
            Chittagong City
          </div>

          <div className="glass pointer-events-none absolute inset-x-2 bottom-2 z-[500] truncate rounded-xl px-3 py-1.5 text-[10px] font-medium text-muted shadow-sm">
            Tap map or drag pin to set delivery point.
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-line px-3 py-1.5">
          <p className="min-w-0 flex-1 truncate text-[11px] text-subtle">
            {value
              ? `Pinned ${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}${
                  accuracy ? ` · ±${Math.round(accuracy)} m` : ""
                }`
              : "No pin yet — search, GPS or tap the map."}
          </p>
          {value && (
            <button
              type="button"
              onClick={clearPin}
              className="inline-flex min-h-9 shrink-0 items-center px-2 text-[11px] font-bold text-subtle transition hover:text-red-600 dark:hover:text-red-400"
            >
              Clear
            </button>
          )}
          {geoError && (
            <p className="w-full text-[11px] font-medium text-amber-700 dark:text-amber-400">
              {geoError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
