/**
 * Lightweight content equality for small API payloads (orders, notifications,
 * earnings, stats). Used so polling ticks that return identical data do not
 * replace state references or re-render screens.
 */

function normalize(value: unknown): unknown {
  if (value instanceof Map) {
    const entries = Array.from(value.entries())
      .map(([key, entry]) => [String(key), normalize(entry)] as const)
      .sort((a, b) => a[0].localeCompare(b[0]));
    return { __map: entries };
  }
  if (value instanceof Set) {
    return {
      __set: Array.from(value.values())
        .map((entry) => JSON.stringify(normalize(entry) ?? null))
        .sort(),
    };
  }
  if (Array.isArray(value)) {
    return value.map(normalize);
  }
  if (value !== null && typeof value === "object") {
    const record = value as { [key: string]: unknown };
    const out: { [key: string]: unknown } = {};
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry !== undefined) {
        out[key] = normalize(entry);
      }
    }
    return out;
  }
  return value;
}

export function dataEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

export function sameSet(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): boolean {
  if (a === b) {
    return true;
  }
  if (a.size !== b.size) {
    return false;
  }
  for (const value of a) {
    if (!b.has(value)) {
      return false;
    }
  }
  return true;
}
