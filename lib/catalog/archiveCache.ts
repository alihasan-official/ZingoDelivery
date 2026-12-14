type ArchiveCacheEntry = {
  data: Uint8Array;
  touchedAt: number;
};

type GlobalWithArchiveCache = typeof globalThis & {
  __zingoCatalogArchiveCache?: Map<string, ArchiveCacheEntry>;
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_BYTES = 200 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 2;

function cache(): Map<string, ArchiveCacheEntry> {
  const store = globalThis as GlobalWithArchiveCache;
  if (!store.__zingoCatalogArchiveCache) {
    store.__zingoCatalogArchiveCache = new Map();
  }
  return store.__zingoCatalogArchiveCache;
}

function totalBytes(): number {
  let total = 0;
  cache().forEach((entry) => {
    total += entry.data.byteLength;
  });
  return total;
}

function oldestEntry(exceptBatchId: string): string | null {
  let oldestId: string | null = null;
  let oldestTime = Number.POSITIVE_INFINITY;

  cache().forEach((entry, batchId) => {
    if (batchId === exceptBatchId) {
      return;
    }
    const expired = Date.now() - entry.touchedAt > CACHE_TTL_MS;
    if (expired) {
      cache().delete(batchId);
      return;
    }
    if (entry.touchedAt < oldestTime) {
      oldestTime = entry.touchedAt;
      oldestId = batchId;
    }
  });

  return oldestId;
}

function prune(exceptBatchId: string): void {
  while (cache().size > MAX_CACHE_ENTRIES) {
    const oldest = oldestEntry(exceptBatchId);
    if (!oldest) {
      break;
    }
    cache().delete(oldest);
  }

  while (totalBytes() > MAX_CACHE_BYTES) {
    const oldest = oldestEntry(exceptBatchId);
    if (!oldest) {
      break;
    }
    cache().delete(oldest);
  }
}

export function readCachedArchive(batchId: string): Uint8Array | null {
  const entry = cache().get(batchId);
  if (!entry) {
    return null;
  }
  if (Date.now() - entry.touchedAt > CACHE_TTL_MS) {
    cache().delete(batchId);
    return null;
  }
  entry.touchedAt = Date.now();
  return entry.data;
}

export function cacheArchive(batchId: string, data: Uint8Array): void {
  if (data.byteLength > MAX_CACHE_BYTES) {
    return;
  }
  cache().set(batchId, { data, touchedAt: Date.now() });
  prune(batchId);
}

export function clearCachedArchive(batchId: string): void {
  cache().delete(batchId);
}
