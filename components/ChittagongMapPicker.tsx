"use client";

import L from "leaflet";
import {
  Loader2,
  LocateFixed,
  MapPin,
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
  isWithinChittagong,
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
  mapOpen = true,
}: {
  hub: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint | null) => void;
  onAddressSelect?: (label: string) => void;
  onLocatingChange?: (locating: boolean) => void;
  mapOpen?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const hubMarkerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const onAddressRef = useRef(onAddressSelect);
  const onLocatingRef = useRef(onLocatingChange);
  const valueRef = useRef(value);
  const hubRef = useRef(hub);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const lastSearchedRef = useRef("");
  const isMountedRef = useRef(true);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
    onAddressRef.current = onAddressSelect;
    onLocatingRef.current = onLocatingChange;
    valueRef.current = value;
    hubRef.current = hub;
  }, [onChange, onAddressSelect, onLocatingChange, value, hub]);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      searchAbortRef.current?.abort();
      onLocatingRef.current?.(false);
    };
  }, []);

  const setLocatingState = useCallback((next: boolean) => {
    if (!isMountedRef.current) {
      return;
    }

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
    // Keep the top-left corner free for the current-location action.
    map.zoomControl?.setPosition("topright");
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

  // Re-measure Leaflet whenever the panel opens or its container changes size.
  // The observer must stay attached while the map is visible; otherwise tiles
  // are cropped after rotation, browser-chrome changes, or a late layout pass.
  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !container) {
      return;
    }

    let frame = 0;

    const update = () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
      }

      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (mapRef.current !== map) {
          return;
        }

        map.invalidateSize({ pan: false });

        const pinned = valueRef.current;
        if (pinned) {
          const bounds = L.latLngBounds(
            [hubRef.current, pinned].map(
              (point) => [point.lat, point.lng] as [number, number],
            ),
          );

          if (!map.getBounds().pad(-0.12).contains(bounds)) {
            map.fitBounds(bounds, {
              padding: [30, 30],
              maxZoom: 15,
              animate: false,
            });
          }
        }
      });
    };

    update();
    const settleTimer = window.setTimeout(update, 180);
    const observer = new ResizeObserver(update);
    observer.observe(container);
    window.addEventListener("orientationchange", update);

    return () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
      }
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener("orientationchange", update);
    };
  }, [mapOpen]);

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

  // Debounced auto-search as the user types (450ms), skipping queries
  // already searched or set programmatically by choosing a result.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || trimmed === lastSearchedRef.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch();
    }, 450);
    return () => window.clearTimeout(timer);
    // runSearch reads current state via closure on each query change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Close the results dropdown on outside click or Escape.
  useEffect(() => {
    if (!resultsOpen) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(event.target as Node)
      ) {
        setResultsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setResultsOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [resultsOpen]);

  async function runSearch() {
    const trimmed = query.trim();

    if (trimmed.length < 2) {
      setSearchError("Type at least 2 characters to search Chittagong.");
      setResults([]);
      setResultsOpen(false);
      return;
    }

    lastSearchedRef.current = trimmed;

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
      if (searchAbortRef.current === controller) {
        setSearching(false);
      }
    }
  }

  function chooseResult(result: NominatimResult) {
    const point = { lat: Number(result.lat), lng: Number(result.lon) };

    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
      return;
    }

    if (!isWithinChittagong(point)) {
      setSearchError("That place is outside the Chittagong delivery area.");
      setResults([]);
      setResultsOpen(false);
      return;
    }

    commitPoint(point, true);
    lastSearchedRef.current = result.display_name;
    setQuery(result.display_name);
    setResults([]);
    setResultsOpen(false);
    setSearchError(null);
    setGeoError(null);
    onAddressRef.current?.(result.display_name.slice(0, 480));
  }

  function chooseArea(point: MapPoint) {
    commitPoint(point, true);
    setGeoError(null);
    setSearchError(null);
    setResults([]);
    setResultsOpen(false);
  }

  function useCurrentLocation() {
    setGeoError(null);
    setSearchError(null);
    setResults([]);
    setResultsOpen(false);

    if (!navigator.geolocation) {
      setGeoError("This browser cannot read your location. Pin the map instead.");
      return;
    }

    setLocatingState(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!isMountedRef.current) {
          return;
        }

        const next = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };

        if (!isWithinChittagong(next)) {
          setGeoError(
            "Your GPS point is outside the Chittagong delivery area. Pin your location on the map instead.",
          );
          setLocatingState(false);
          return;
        }

        commitPoint(next, true);

        const accuracy = Math.round(position.coords.accuracy);
        setGeoError(
          accuracy > 120
            ? `GPS accuracy is about ${accuracy} m. Drag the pin to your exact gate.`
            : null,
        );
        setLocatingState(false);
      },
      (error) => {
        if (!isMountedRef.current) {
          return;
        }

        if (error.code === error.PERMISSION_DENIED) {
          setGeoError(
            "Location permission was denied. Allow it in your browser settings or pin the map instead.",
          );
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setGeoError(
            "GPS is unavailable right now. Move near a window and retry, or pin the map instead.",
          );
        } else if (error.code === error.TIMEOUT) {
          setGeoError(
            "GPS took too long to respond. Move near a window and retry, or pin the map instead.",
          );
        } else {
          setGeoError("Could not read your location. Pin the map instead.");
        }

        setLocatingState(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  const clearPin = () => {
    onChangeRef.current(null);
    setGeoError(null);
  };

  return (
    <div className="relative" ref={searchBoxRef}>
      <div className="card-flat max-w-full min-w-0">
        <div className="relative rounded-t-2xl border-b border-line p-2">
          <div className="flex w-full min-w-0 items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    void runSearch();
                  }
                }}
                placeholder="Search area, road or landmark in Chittagong"
                className="min-w-0 flex-1 field-compact pl-9 pr-8"
                aria-label="Search for a location in Chittagong"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    lastSearchedRef.current = "";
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
              type="button"
              onClick={() => void runSearch()}
              disabled={searching}
              className="btn btn-sm btn-dark shrink-0 px-3"
            >
              {searching ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Search size={14} aria-hidden="true" />
              )}
              Search
            </button>
          </div>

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

          <div className="hide-scrollbar flex w-full max-w-full min-w-0 overflow-x-auto gap-2 pb-1">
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
        </div>

        <div className="relative max-w-full min-w-0">
          <button
            type="button"
            onClick={useCurrentLocation}
            disabled={locating}
            aria-label="Use My GPS"
            className="absolute left-3 top-3 z-[550] inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-brand-200 bg-brand-50/95 px-3 py-1.5 text-xs font-bold text-brand-700 shadow-lg backdrop-blur transition hover:bg-brand-100 disabled:opacity-60 dark:border-brand-900 dark:bg-brand-950/80 dark:text-brand-300 dark:hover:bg-brand-950"
          >
            {locating ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed size={14} aria-hidden="true" />
            )}
            <span>{locating ? "Locating…" : "Use My GPS"}</span>
          </button>

          <div
            ref={containerRef}
            className="zingo-map-canvas relative z-0 w-full max-w-full min-w-0 overflow-hidden rounded-xl bg-surface-2"
          />

          <div className="absolute bottom-3 left-3 z-[550] flex items-center gap-1.5">
            {value && (
              <button
                type="button"
                onClick={clearPin}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface/95 text-subtle shadow-md backdrop-blur transition hover:text-red-600 dark:hover:text-red-400"
                aria-label="Clear pinned location"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-line px-3 py-1.5">
          <p className="text-[11px] text-subtle">
            {value
              ? `Pinned at ${value.lat.toFixed(5)}, ${value.lng.toFixed(5)} — drag the pin to adjust.`
              : "No pin yet — search an area, use GPS, or tap the map."}
          </p>
          {geoError && (
            <p
              role="status"
              className="text-[11px] font-medium text-amber-700 dark:text-amber-400"
            >
              {geoError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
