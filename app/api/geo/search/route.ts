import { NextResponse, type NextRequest } from "next/server";

import {
  CHITTAGONG_BOUNDS,
  CHITTAGONG_CENTER,
  CHITTAGONG_SEARCH_VIEWBOX,
  isWithinChittagong,
} from "@/lib/geo/chittagong";
import {
  GEO_USER_AGENT,
  TtlLruCache,
  UpstreamGate,
  getNominatimOrigin,
  getPhotonOrigin,
  singleFlight,
} from "@/lib/geo/upstream";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SearchResult = {
  display_name: string;
  lat: string;
  lon: string;
};

const SEARCH_CACHE_TTL_MS = 30 * 60_000;
const UPSTREAM_TIMEOUT_MS = 3500;
// Public Nominatim/Photon ask for at most ~1 request/second and caching.
const PUBLIC_SEARCH_MIN_INTERVAL_MS = 1100;
const PUBLIC_SEARCH_COOLDOWN_MS = 30_000;

const searchCache = new TtlLruCache<SearchResult[]>(300, SEARCH_CACHE_TTL_MS);
const searchInFlight = new Map<string, Promise<SearchResult[] | null>>();
const nominatimGate = new UpstreamGate(PUBLIC_SEARCH_MIN_INTERVAL_MS);
const photonGate = new UpstreamGate(PUBLIC_SEARCH_MIN_INTERVAL_MS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function normalizeQuery(raw: string | null): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length < 2 || trimmed.length > 120) {
    return null;
  }
  return trimmed;
}

function parseNominatimResults(value: unknown): SearchResult[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const results: SearchResult[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }
    const displayName = entry.display_name;
    const latRaw = entry.lat;
    const lonRaw = entry.lon;
    if (
      typeof displayName !== "string" ||
      displayName.trim().length === 0 ||
      (typeof latRaw !== "string" && typeof latRaw !== "number") ||
      (typeof lonRaw !== "string" && typeof lonRaw !== "number")
    ) {
      continue;
    }
    const lat = Number(latRaw);
    const lon = Number(lonRaw);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      !isWithinChittagong({ lat, lng: lon })
    ) {
      continue;
    }
    results.push({
      display_name: displayName.trim().slice(0, 480),
      lat: String(latRaw),
      lon: String(lonRaw),
    });
    if (results.length >= 6) {
      break;
    }
  }
  return results;
}

function parsePhotonResults(value: unknown): SearchResult[] | null {
  if (!isRecord(value) || !Array.isArray(value.features)) {
    return null;
  }
  const results: SearchResult[] = [];

  for (const entry of value.features) {
    if (!isRecord(entry)) {
      continue;
    }
    const geometry = entry.geometry;
    const properties = entry.properties;
    if (!isRecord(geometry) || !isRecord(properties)) {
      continue;
    }
    const coordinates = geometry.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      continue;
    }
    const lon = coordinates[0];
    const lat = coordinates[1];
    if (
      typeof lon !== "number" ||
      typeof lat !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      !isWithinChittagong({ lat, lng: lon })
    ) {
      continue;
    }

    const countryCode = nonEmptyString(properties.countrycode)?.toLowerCase();
    if (countryCode && countryCode !== "bd") {
      continue;
    }

    const streetLine = [
      nonEmptyString(properties.housenumber),
      nonEmptyString(properties.street),
    ]
      .filter((part): part is string => part !== null)
      .join(" ");
    const parts = [
      nonEmptyString(properties.name),
      streetLine.length > 0 ? streetLine : null,
      nonEmptyString(properties.district),
      nonEmptyString(properties.city),
      nonEmptyString(properties.state),
    ].filter((part): part is string => part !== null);
    const uniqueParts = [...new Set(parts)];
    if (uniqueParts.length === 0) {
      continue;
    }

    results.push({
      display_name: uniqueParts.join(", ").slice(0, 480),
      lat: String(lat),
      lon: String(lon),
    });
    if (results.length >= 6) {
      break;
    }
  }

  return results;
}

async function fetchUpstreamNominatim(
  query: string,
  origin: string,
  isPublicDemo: boolean,
): Promise<SearchResult[] | null> {
  if (isPublicDemo && nominatimGate.isCoolingDown()) {
    return null;
  }
  if (isPublicDemo) {
    const turn = await nominatimGate.waitTurn();
    if (!turn) {
      return null;
    }
  }

  const url = new URL(`${origin}/search`);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("q", query);
  url.searchParams.set("viewbox", CHITTAGONG_SEARCH_VIEWBOX);
  url.searchParams.set("bounded", "1");
  url.searchParams.set("countrycodes", "bd");
  url.searchParams.set("limit", "6");
  url.searchParams.set("addressdetails", "0");
  url.searchParams.set("accept-language", "en");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Accept-Language": "en",
        "User-Agent": GEO_USER_AGENT,
      },
      cache: "no-store",
    });
    if (!response.ok) {
      if (isPublicDemo) {
        nominatimGate.coolDown(PUBLIC_SEARCH_COOLDOWN_MS);
      }
      return null;
    }
    const parsed = parseNominatimResults(await response.json());
    if (!parsed && isPublicDemo) {
      nominatimGate.coolDown(PUBLIC_SEARCH_COOLDOWN_MS);
    }
    return parsed;
  } catch {
    if (isPublicDemo) {
      nominatimGate.coolDown(PUBLIC_SEARCH_COOLDOWN_MS);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchUpstreamPhoton(
  query: string,
  origin: string,
  isPublicDemo: boolean,
): Promise<SearchResult[] | null> {
  if (isPublicDemo && photonGate.isCoolingDown()) {
    return null;
  }
  if (isPublicDemo) {
    const turn = await photonGate.waitTurn();
    if (!turn) {
      return null;
    }
  }

  const url = new URL(`${origin}/api/`);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "6");
  url.searchParams.set("lang", "en");
  url.searchParams.set(
    "bbox",
    [
      CHITTAGONG_BOUNDS.west,
      CHITTAGONG_BOUNDS.south,
      CHITTAGONG_BOUNDS.east,
      CHITTAGONG_BOUNDS.north,
    ].join(","),
  );
  url.searchParams.set("lat", String(CHITTAGONG_CENTER.lat));
  url.searchParams.set("lon", String(CHITTAGONG_CENTER.lng));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Accept-Language": "en",
        "User-Agent": GEO_USER_AGENT,
      },
      cache: "no-store",
    });
    if (!response.ok) {
      if (isPublicDemo) {
        photonGate.coolDown(PUBLIC_SEARCH_COOLDOWN_MS);
      }
      return null;
    }
    const parsed = parsePhotonResults(await response.json());
    if (!parsed && isPublicDemo) {
      photonGate.coolDown(PUBLIC_SEARCH_COOLDOWN_MS);
    }
    return parsed;
  } catch {
    if (isPublicDemo) {
      photonGate.coolDown(PUBLIC_SEARCH_COOLDOWN_MS);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchPlaces(query: string): Promise<SearchResult[] | null> {
  const nominatim = getNominatimOrigin();
  const nominatimResults = await singleFlight(
    searchInFlight,
    `nominatim:${query.toLowerCase()}`,
    () =>
      fetchUpstreamNominatim(
        query,
        nominatim.origin,
        nominatim.isPublicDemo,
      ),
  );

  if (nominatimResults && nominatimResults.length > 0) {
    return nominatimResults;
  }

  // Nominatim has no match (or is unavailable). Photon is a free/self-hostable
  // fallback with different OSM coverage; only one extra request is made and
  // the combined result is cached for 30 minutes.
  const photon = getPhotonOrigin();
  const photonResults = await singleFlight(
    searchInFlight,
    `photon:${query.toLowerCase()}`,
    () => fetchUpstreamPhoton(query, photon.origin, photon.isPublicDemo),
  );

  if (photonResults && photonResults.length > 0) {
    return photonResults;
  }

  return nominatimResults;
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  }

  const query = normalizeQuery(request.nextUrl.searchParams.get("q"));
  if (!query) {
    return NextResponse.json({ code: "invalid_query" }, { status: 400 });
  }

  const key = query.toLowerCase();
  const cached = searchCache.get(key);
  if (cached) {
    return NextResponse.json(
      { results: cached },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const results = await searchPlaces(query);
  if (!results) {
    return NextResponse.json(
      { code: "geocoder_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  searchCache.set(key, results);
  return NextResponse.json(
    { results },
    { headers: { "Cache-Control": "no-store" } },
  );
}
