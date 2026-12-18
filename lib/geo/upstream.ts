export const DEFAULT_OSRM_ORIGIN = "https://router.project-osrm.org";
export const DEFAULT_NOMINATIM_ORIGIN = "https://nominatim.openstreetmap.org";
export const DEFAULT_PHOTON_ORIGIN = "https://photon.komoot.io";
export const GEO_USER_AGENT = "ZingoDelivery-CTG/1.0";

type CacheEntry<V> = { value: V; expiresAt: number };

/**
 * Small in-memory TTL + LRU cache for server-side upstream calls. Serverless
 * instances each keep their own copy; this still removes duplicate work on a
 * warm instance without adding a paid cache dependency.
 */
export class TtlLruCache<V> {
  private readonly entries = new Map<string, CacheEntry<V>>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number,
  ) {}

  get(key: string): V | null {
    const entry = this.entries.get(key);
    if (!entry) {
      return null;
    }
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (typeof oldest !== "string") {
        break;
      }
      this.entries.delete(oldest);
    }
  }
}

export function singleFlight<T>(
  inFlight: Map<string, Promise<T>>,
  key: string,
  task: () => Promise<T>,
): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) {
    return existing;
  }

  const promise = task();
  inFlight.set(key, promise);
  void promise
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    })
    .catch(() => undefined);
  return promise;
}

function delay(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (ms <= 0) {
    return Promise.resolve(!signal?.aborted);
  }
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Serialises calls to a shared public demo upstream (for example the public
 * OSRM/Nominatim instances) and enforces a failure cooldown so an outage is
 * not hammered. Self-hosted origins should use a zero interval.
 */
export class UpstreamGate {
  private lastStartedAt = 0;
  private cooldownUntil = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly minIntervalMs: number) {}

  isCoolingDown(): boolean {
    return Date.now() < this.cooldownUntil;
  }

  coolDown(ms: number): void {
    this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + ms);
  }

  async waitTurn(signal?: AbortSignal): Promise<boolean> {
    if (this.minIntervalMs <= 0) {
      return !signal?.aborted;
    }

    let release = (): void => undefined;
    const previous = this.queue;
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      if (signal?.aborted) {
        return false;
      }
      const waitMs = this.lastStartedAt + this.minIntervalMs - Date.now();
      if (waitMs > 0) {
        const ready = await delay(waitMs, signal);
        if (!ready || signal?.aborted) {
          return false;
        }
      }
      this.lastStartedAt = Date.now();
      return true;
    } finally {
      release();
    }
  }
}

function normalizeHttpUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** Returns the OSRM origin and whether it is the shared public demo server. */
export function getOsrmOrigin(): { origin: string; isPublicDemo: boolean } {
  const configured = normalizeHttpUrl(process.env.OSRM_BASE_URL);
  const origin = (
    configured ??
    DEFAULT_OSRM_ORIGIN
  ).replace(/\/(?:route|table)\/v1\/driving$/i, "");
  return {
    origin,
    isPublicDemo: origin === DEFAULT_OSRM_ORIGIN,
  };
}

export function getNominatimOrigin(): {
  origin: string;
  isPublicDemo: boolean;
} {
  const configured = normalizeHttpUrl(process.env.NOMINATIM_BASE_URL);
  const origin = (configured ?? DEFAULT_NOMINATIM_ORIGIN).replace(
    /\/search$/i,
    "",
  );
  return {
    origin,
    isPublicDemo: origin === DEFAULT_NOMINATIM_ORIGIN,
  };
}

/** Optional Photon fallback for when Nominatim is unavailable. */
export function getPhotonOrigin(): {
  origin: string;
  isPublicDemo: boolean;
} {
  const configured = normalizeHttpUrl(process.env.PHOTON_BASE_URL);
  const origin = (configured ?? DEFAULT_PHOTON_ORIGIN).replace(/\/api$/i, "");
  return {
    origin,
    isPublicDemo: origin === DEFAULT_PHOTON_ORIGIN,
  };
}
