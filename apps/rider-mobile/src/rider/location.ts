import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";

import { uuidV4 } from "@/lib/base64";
import { supabase } from "@/lib/supabase";

/** Background task that keeps the rider's delivery location fresh. */
export const LOCATION_TASK_NAME = "zingo-rider-gps-publish";

/**
 * SecureStore flag toggled by the provider when this rider has an active
 * order or trip. update_rider_location() only accepts fixes from riders with
 * active deliveries, so the headless background task stays quiet otherwise.
 */
const ACTIVE_WORK_KEY = "zingo_rider_active_work_v1";

/**
 * One persisted GPS session id shared by the foreground watcher and the
 * headless background task. Combined with the device capture timestamp as the
 * sequence number, this keeps both publishers moving forward instead of each
 * context resetting the sequence and getting its later fixes rejected.
 */
const GPS_SESSION_KEY = "zingo_rider_gps_session_v1";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedSessionId: string | null = null;
let sessionPromise: Promise<string> | null = null;

export type RiderFix = {
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  capturedAt: number;
};

export type LocationPermissionInfo = {
  granted: boolean;
  canAskAgain: boolean;
};

export type RiderLocationSubscription = {
  remove: () => void;
};

type LocationTaskData = {
  locations?: Location.LocationObject[];
};

function isValidCoordinate(lat: number | null, lng: number | null): boolean {
  return (
    lat !== null &&
    lng !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function normalizeFix(location: Location.LocationObject): RiderFix | null {
  const coords = location.coords;
  if (!isValidCoordinate(coords.latitude, coords.longitude)) {
    return null;
  }
  const accuracy =
    typeof coords.accuracy === "number" &&
    Number.isFinite(coords.accuracy) &&
    coords.accuracy >= 0
      ? coords.accuracy
      : null;
  const heading =
    typeof coords.heading === "number" &&
    Number.isFinite(coords.heading) &&
    coords.heading >= 0 &&
    coords.heading <= 360
      ? coords.heading
      : null;
  const speed =
    typeof coords.speed === "number" &&
    Number.isFinite(coords.speed) &&
    coords.speed >= 0
      ? coords.speed
      : null;
  const capturedAt =
    typeof location.timestamp === "number" &&
    Number.isFinite(location.timestamp) &&
    location.timestamp > 0
      ? location.timestamp
      : Date.now();
  return {
    lat: coords.latitude,
    lng: coords.longitude,
    accuracy,
    heading,
    speed,
    capturedAt,
  };
}

export async function getForegroundPermission(): Promise<LocationPermissionInfo> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    return {
      granted: permission.granted,
      canAskAgain: permission.canAskAgain,
    };
  } catch {
    return { granted: false, canAskAgain: false };
  }
}

export async function requestForegroundPermission(): Promise<LocationPermissionInfo> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    return {
      granted: permission.granted,
      canAskAgain: permission.canAskAgain,
    };
  } catch {
    return { granted: false, canAskAgain: false };
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, ms);
    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
  });
}

/**
 * Reads a usable current GPS fix. Falls back to a recent cached fix when the
 * device is slow to produce a new satellite/network position.
 */
export async function getCurrentFix(): Promise<{
  fix: RiderFix | null;
  error: string | null;
}> {
  try {
    const fresh = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }),
      12000,
    );
    if (fresh) {
      const fix = normalizeFix(fresh);
      if (fix) {
        return { fix, error: null };
      }
    }
  } catch {
    // Fall through to the last known fix below.
  }

  try {
    const cached = await Location.getLastKnownPositionAsync({
      maxAge: 120000,
    });
    if (cached) {
      const fix = normalizeFix(cached);
      if (fix) {
        return { fix, error: null };
      }
    }
  } catch {
    // No cached fix available.
  }

  return {
    fix: null,
    error:
      "Could not read your GPS location yet. Move to an open area and tap Update location.",
  };
}

export async function watchRiderLocation(
  onFix: (fix: RiderFix) => void,
  onError: (message: string) => void,
): Promise<RiderLocationSubscription | null> {
  try {
    const subscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 5000,
        distanceInterval: 8,
      },
      (location) => {
        const fix = normalizeFix(location);
        if (fix) {
          onFix(fix);
        }
      },
      () => {
        onError("Location updates were interrupted. Checking GPS again…");
      },
    );
    return { remove: () => subscription.remove() };
  } catch {
    return null;
  }
}

export type RiderLocationPublishResult = {
  /** The RPC call itself completed (even if the server rejected the fix). */
  ok: boolean;
  accepted: boolean;
  reason: string | null;
  message: string | null;
};

function parsePublishResult(data: unknown): {
  accepted: boolean;
  reason: string | null;
} {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return { accepted: true, reason: null };
  }
  const record = data as { [key: string]: unknown };
  const reason = typeof record.reason === "string" ? record.reason : null;
  return {
    accepted: record.accepted !== false,
    reason,
  };
}

async function getOrCreateGpsSessionId(): Promise<string> {
  if (cachedSessionId) {
    return cachedSessionId;
  }
  if (!sessionPromise) {
    sessionPromise = (async (): Promise<string> => {
      try {
        const stored = await SecureStore.getItemAsync(GPS_SESSION_KEY);
        if (stored && UUID_PATTERN.test(stored)) {
          cachedSessionId = stored;
          return stored;
        }
      } catch {
        // Fall through to a fresh id; the capture timestamp still keeps the
        // sequence monotonic even when secure storage is unavailable.
      }
      const created = uuidV4();
      try {
        await SecureStore.setItemAsync(GPS_SESSION_KEY, created);
      } catch {
        // Best effort only.
      }
      cachedSessionId = created;
      return created;
    })().finally(() => {
      sessionPromise = null;
    });
  }
  return sessionPromise;
}

/**
 * Publishes one fix. The sequence is the device capture time (milliseconds),
 * which is monotonic across the foreground watcher, background task and app
 * restarts. Re-sending the same fix is therefore rejected as a duplicate
 * instead of poisoning the sequence for the next fresh fix.
 */
export async function publishRiderLocation(
  fix: RiderFix,
): Promise<RiderLocationPublishResult> {
  const sessionId = await getOrCreateGpsSessionId();
  const sequence = Math.max(1, Math.floor(fix.capturedAt));
  const { data, error } = await supabase.rpc("update_rider_location", {
    p_lat: fix.lat,
    p_lng: fix.lng,
    p_accuracy_meters: fix.accuracy,
    p_heading_degrees: fix.heading,
    p_speed_mps: fix.speed,
    p_session_id: sessionId,
    p_sequence_number: sequence,
    p_captured_at: new Date(fix.capturedAt).toISOString(),
  });
  if (error) {
    return {
      ok: false,
      accepted: false,
      reason: null,
      message: error.message,
    };
  }
  const parsed = parsePublishResult(data);
  return {
    ok: true,
    accepted: parsed.accepted,
    reason: parsed.reason,
    message: parsed.accepted
      ? null
      : parsed.reason === "stale_capture" || parsed.reason === "stale_sequence"
        ? "A newer GPS fix is already stored."
        : "The server did not accept the last GPS fix.",
  };
}

export async function markActiveWorkStored(active: boolean): Promise<void> {
  try {
    if (active) {
      await SecureStore.setItemAsync(ACTIVE_WORK_KEY, "1");
    } else {
      await SecureStore.deleteItemAsync(ACTIVE_WORK_KEY);
    }
  } catch {
    // Background publishing is best-effort if secure storage is unavailable.
  }
}

export async function ensureBackgroundRiderTracking(): Promise<boolean> {
  try {
    const permission = await Location.getBackgroundPermissionsAsync();
    if (!permission.granted) {
      return false;
    }
    const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(
      LOCATION_TASK_NAME,
    );
    if (alreadyRunning) {
      return true;
    }
    await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 20000,
      distanceInterval: 25,
      deferredUpdatesInterval: 20000,
      deferredUpdatesDistance: 25,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: "ZingoDelivery Rider is online",
        notificationBody:
          "Keeping your delivery location and nearby offers up to date.",
        notificationColor: "#047857",
        killServiceOnDestroy: false,
      },
    });
    return true;
  } catch {
    return false;
  }
}

/** Requests background location permission without starting tracking. */
export async function requestBackgroundPermission(): Promise<boolean> {
  try {
    const current = await Location.getBackgroundPermissionsAsync();
    if (current.granted) {
      return true;
    }
    if (!current.canAskAgain) {
      return false;
    }
    const requested = await Location.requestBackgroundPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

/** Prompts for "Allow all the time" background location, then starts tracking. */
export async function requestBackgroundRiderTracking(): Promise<boolean> {
  const granted = await requestBackgroundPermission();
  if (!granted) {
    return false;
  }
  return ensureBackgroundRiderTracking();
}

export async function stopBackgroundRiderTracking(): Promise<void> {
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(
      LOCATION_TASK_NAME,
    );
    if (started) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
    }
  } catch {
    // Nothing to stop, or the OS already stopped the service.
  }
}

if (!TaskManager.isTaskDefined(LOCATION_TASK_NAME)) {
  TaskManager.defineTask<LocationTaskData>(
    LOCATION_TASK_NAME,
    async ({ data, error }) => {
      if (error || !data) {
        return;
      }
      const locations = data.locations;
      if (!Array.isArray(locations) || locations.length === 0) {
        return;
      }
      const latest = locations[locations.length - 1];
      if (!latest) {
        return;
      }
      const fix = normalizeFix(latest);
      if (!fix) {
        return;
      }
      try {
        const activeWork = await SecureStore.getItemAsync(ACTIVE_WORK_KEY);
        if (activeWork !== "1") {
          return;
        }
        // Same persisted session + capture-time sequence as the foreground
        // watcher, so both contexts can interleave without stale-sequence
        // lockout.
        await publishRiderLocation(fix);
      } catch {
        // Headless task runs cannot surface errors; the next fix retries.
      }
    },
  );
}
