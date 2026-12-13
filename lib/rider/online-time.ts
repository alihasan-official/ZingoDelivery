/**
 * On-duty time is measured on the rider's own device while the panel is open
 * and visible. It is intentionally device-local: the platform has no
 * server-side shift clock, so inventing one from order timestamps would be
 * misleading. The value is persisted per Dhaka calendar day.
 */

export const ONLINE_UPDATE_EVENT = "zingo-rider-online-update";

const KEY_PREFIX = "zingo-rider-online-";

function dhakaDateKey(date = new Date()): string {
  // Dhaka is UTC+6 with no daylight saving.
  const shifted = new Date(date.getTime() + 6 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function storageKey(date = new Date()): string {
  return `${KEY_PREFIX}${dhakaDateKey(date)}`;
}

export function readOnlineSeconds(date = new Date()): number {
  if (typeof window === "undefined") {
    return 0;
  }

  try {
    const raw = window.localStorage.getItem(storageKey(date));
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

export function addOnlineSeconds(seconds: number): void {
  if (typeof window === "undefined" || !Number.isFinite(seconds) || seconds <= 0) {
    return;
  }

  const key = storageKey();
  try {
    const current = readOnlineSeconds();
    window.localStorage.setItem(key, String(current + Math.floor(seconds)));
    window.dispatchEvent(new Event(ONLINE_UPDATE_EVENT));
  } catch {
    // Private-mode storage failures must never break dispatch.
  }
}

export function formatOnlineDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, totalSeconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return `${minutes}m`;
}
