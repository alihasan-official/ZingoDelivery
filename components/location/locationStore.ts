/**
 * Saved delivery location shared by the entry gate, navbar pill and
 * checkout. Stored only in localStorage (no schema changes); the zone is
 * always derived from the coordinates at checkout time.
 */

export type SavedLocation = {
  lat: number;
  lng: number;
  /** GPS accuracy radius in metres, when known. */
  accuracy: number | null;
  label: string;
  source: "gps" | "map" | "area";
  savedAt: number;
};

export const LOCATION_STORAGE_KEY = "zingo-location";
export const LOCATION_OPEN_EVENT = "zingo:open-location";
export const LOCATION_CHANGED_EVENT = "zingo:location-changed";

/** Keep in sync with CHITTAGONG_BOUNDS in components/map/mapConfig.ts. */
export const COVERAGE_BOUNDS = {
  south: 22.1,
  west: 91.6,
  north: 22.6,
  east: 92.0,
};

export function isWithinCoverage(point: {
  lat: number;
  lng: number;
}): boolean {
  return (
    point.lat >= COVERAGE_BOUNDS.south &&
    point.lat <= COVERAGE_BOUNDS.north &&
    point.lng >= COVERAGE_BOUNDS.west &&
    point.lng <= COVERAGE_BOUNDS.east
  );
}

export function readSavedLocation(): SavedLocation | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    const lat = record.lat;
    const lng = record.lng;

    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }

    return {
      lat,
      lng,
      accuracy:
        typeof record.accuracy === "number" &&
        Number.isFinite(record.accuracy)
          ? record.accuracy
          : null,
      label:
        typeof record.label === "string" && record.label.trim()
          ? record.label
          : "Current location",
      source:
        record.source === "map" || record.source === "area"
          ? record.source
          : "gps",
      savedAt:
        typeof record.savedAt === "number" ? record.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveLocation(
  location: Omit<SavedLocation, "savedAt">,
): SavedLocation {
  const saved: SavedLocation = { ...location, savedAt: Date.now() };

  try {
    window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Storage may be unavailable (private mode); the in-memory event below
    // still lets the open page use the location.
  }

  window.dispatchEvent(new Event(LOCATION_CHANGED_EVENT));
  return saved;
}

export function requestLocationGate(): void {
  window.dispatchEvent(new Event(LOCATION_OPEN_EVENT));
}
