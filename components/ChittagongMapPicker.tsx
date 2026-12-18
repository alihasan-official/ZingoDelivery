"use client";

import L from "leaflet";
import {
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  CHITTAGONG_CENTER,
  addChittagongBaseLayer,
  createCustomerPinIcon,
  createOriginPinIcon,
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
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [];
  }

  const record = value as Record<string, unknown>;
  const rawResults = record.results;
  if (!Array.isArray(rawResults)) {
    return [];
  }

  const results: NominatimResult[] = [];

  for (const entry of rawResults) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }

    const item = entry as Record<string, unknown>;
    const displayName = item.display_name;
    const lat = item.lat;
    const lon = item.lon;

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
  origin,
  value,
  onChange,
  onAddressSelect,
  onLocatingChange,
  mapOpen = true,
  large = false,
  searchFocusSignal = 0,
}: {
  origin: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint | null) => void;
  onAddressSelect?: (label: string) => void;
  onLocatingChange?: (locating: boolean) => void;
  mapOpen?: boolean;
  large?: boolean;
  searchFocusSignal?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const originMarkerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const onAddressRef = useRef(onAddressSelect);
  const onLocatingRef = useRef(onLocatingChange);
  const valueRef = useRef(value);
  const originRef = useRef(origin);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchCacheRef = useRef<Map<string, NominatimResult[]>>(new Map());
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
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
    originRef.current = origin;
  }, [onChange, onAddressSelect, onLocatingChange, value, origin]);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      searchAbortRef.current?.abort();
      onLocatingRef.current?.(false);
    };
  }, []);

  useEffect(() => {
    if (searchFocusSignal > 0) {
      searchInputRef.current?.focus();
    }
  }, [searchFocusSignal]);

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

    const initial = valueRef.current ?? originRef.current ?? CHITTAGONG_CENTER;
    const map = createMap(container, initial);
    // Keep the top-left corner free for the current-location action.
    map.zoomControl?.setPosition("topright");
    addChittagongBaseLayer(map);

    const originMarker = L.marker([originRef.current.lat, originRef.current.lng], {
      icon: createOriginPinIcon(),
      keyboard: false,
      zIndexOffset: -100,
    }).addTo(map);
    originMarker.bindTooltip("Zingo origin", { direction: "top", offset: [0, -14] });
    originMarkerRef.current = originMarker;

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
      originMarkerRef.current = null;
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
            [originRef.current, pinned].map(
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

  // Keep the origin marker aligned with the selected delivery zone.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (originMarkerRef.current) {
      originMarkerRef.current.setLatLng([origin.lat, origin.lng]);
    }
  }, [origin]);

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
    searchAbortRef.current = null;

    const cacheKey = trimmed.toLowerCase();
    const cached = searchCacheRef.current.get(cacheKey);
    if (cached) {
      setSearching(false);
      setResults(cached);
      setResultsOpen(true);
      setSearchError(
        cached.length === 0
          ? "No place found inside Chittagong. Try a nearby landmark."
          : null,
      );
      return;
    }

    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setSearchError(null);

    try {
      const url = new URL("/api/geo/search", window.location.origin);
      url.searchParams.set("q", trimmed);

      const response = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        throw new Error("Search unavailable");
      }

      const parsed = parseResults(await response.json());
      if (parsed.length > 0) {
        const cache = searchCacheRef.current;
        cache.set(cacheKey, parsed);
        while (cache.size > 60) {
          const oldest = cache.keys().next().value;
          if (typeof oldest !== "string") {
            break;
          }
          cache.delete(oldest);
        }
      }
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

  const mapLinkPoint = value ?? origin;

  return (
    <div className="relative" ref={searchBoxRef}>
      <div className="relative">
        <div className="flex min-h-[52px] items-center gap-2 rounded-full bg-surface-2 px-4 ring-1 ring-inset ring-line transition focus-within:ring-2 focus-within:ring-brand-600/30">
          <Search
            size={18}
            className="shrink-0 text-muted"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void runSearch();
              }
            }}
            placeholder="Search area, road or landmark…"
            className="min-h-11 w-full min-w-0 flex-1 border-0 bg-transparent px-0 text-base text-content outline-none placeholder:text-muted focus:ring-0"
            aria-label="Search for a location in Chittagong"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          {searching && (
            <Loader2
              size={16}
              className="shrink-0 animate-spin text-brand-600"
              aria-hidden="true"
            />
          )}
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
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-subtle transition hover:bg-surface hover:text-content"
              aria-label="Clear search"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
          <span
            className="hidden h-6 w-px shrink-0 bg-line min-[360px]:block"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={useCurrentLocation}
            disabled={locating}
            aria-label="Use My GPS"
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-brand-700 transition hover:text-brand-800 disabled:opacity-60 dark:text-brand-300 dark:hover:text-brand-200"
          >
            {locating ? (
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed size={17} aria-hidden="true" />
            )}
            <span className="hidden min-[360px]:inline">
              {locating ? "Locating…" : "My GPS"}
            </span>
          </button>
        </div>

        {resultsOpen && results.length > 0 && (
          <div className="absolute inset-x-0 top-full z-[1200] mt-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
            <ul className="max-h-56 divide-y divide-line overflow-auto">
              {results.map((result, index) => (
                <li key={`${result.lat}-${result.lon}-${index}`}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseResult(result)}
                    className="flex w-full items-start gap-2 px-3.5 py-3 text-left text-xs text-muted transition hover:bg-brand-50 dark:hover:bg-brand-950/50"
                  >
                    <MapPin
                      size={14}
                      className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                    <span className="line-clamp-2 font-semibold text-content">
                      {result.display_name}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {searchError && (
        <p className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
          {searchError}
        </p>
      )}

      <div className="relative mt-3 overflow-hidden rounded-2xl border border-line bg-surface-2">
        <div
          ref={containerRef}
          className={`zingo-map-canvas relative z-0 w-full max-w-full min-w-0 bg-surface-2 ${
            large ? "zingo-map-canvas-lg" : ""
          }`}
        />

        <div className="pointer-events-none absolute left-1/2 top-3 z-[550] -translate-x-1/2 whitespace-nowrap rounded-full bg-surface/95 px-3 py-1.5 text-[11px] font-bold text-content shadow-md backdrop-blur">
          Tap the map or drag the pin
        </div>

        <a
          href={`https://www.openstreetmap.org/?mlat=${mapLinkPoint.lat}&mlon=${mapLinkPoint.lng}#map=16/${mapLinkPoint.lat}/${mapLinkPoint.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute bottom-3 left-3 z-[550] inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface/95 px-3 py-1.5 text-[11px] font-bold text-content shadow-md backdrop-blur transition hover:bg-surface"
        >
          <Maximize2 size={12} aria-hidden="true" />
          View Larger Map
        </a>
      </div>

      {geoError && (
        <p
          role="status"
          className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400"
        >
          {geoError}
        </p>
      )}

      <p className="sr-only" role="status">
        {value
          ? `Pinned at ${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}.`
          : "No pin set yet."}
      </p>
    </div>
  );
}
