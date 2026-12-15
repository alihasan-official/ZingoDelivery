import { isJsonObject } from "./html";
import { isSameRegistrableDomain } from "./urlSafety";

/**
 * DeliveryHobe-only category import support.
 *
 * The admin pastes DeliveryHobe category links
 * (https://www.deliveryhobe.com/category/{slug}); each slug resolves to a
 * numeric category id through DeliveryHobe's own public API, and the
 * products feed is then read per category with ?category_id={id}.
 * No other website is handled by this module.
 */

export const DELIVERYHOBE_ORIGIN = "https://www.deliveryhobe.com";
export const DELIVERYHOBE_API_ORIGIN = "https://api.deliveryhobe.com";

/** Stock shown for DeliveryHobe products that are available at the source. */
export const DELIVERYHOBE_DEFAULT_STOCK = 100;

export const DELIVERYHOBE_CATEGORY_FEED_LIMIT = 50;
export const MAX_DELIVERYHOBE_CATEGORY_LINKS = 50;

export type DeliveryHobeCategoryRef = {
  id: number;
  slug: string;
  name: string;
};

const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export function isDeliveryHobeUrl(candidate: string | URL): boolean {
  return isSameRegistrableDomain(candidate, DELIVERYHOBE_ORIGIN);
}

/**
 * Stable supplier identity for a DeliveryHobe product. Both the website
 * importer and the Import Studio write this to public.products.source_key
 * (unique when set), so the same supplier product can never be imported
 * twice.
 */
export function deliveryHobeSourceKey(
  externalId: string | number | null | undefined,
): string | null {
  // The website importer stores API ids as "api:10359" (see platform.ts),
  // while the Import Studio stores the bare number. Both identify the same
  // supplier product, so normalise the prefix before validating.
  const raw =
    typeof externalId === "number"
      ? String(externalId)
      : (externalId ?? "").trim();
  const id = raw.replace(/^api:/i, "").trim();
  return /^\d{1,12}$/.test(id) ? `deliveryhobe:${id}` : null;
}

/**
 * Extract the category slug from whatever the admin pasted: a full
 * DeliveryHobe category URL, a /category/{slug} path, or a bare slug.
 * Returns null for anything else (including other websites' links).
 */
export function extractDeliveryHobeCategorySlug(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  let slug: string | null = null;
  if (/^https?:\/\//i.test(trimmed)) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return null;
    }
    if (!isDeliveryHobeUrl(url)) {
      return null;
    }
    const match = url.pathname.match(/^\/category\/([^/]+)\/?$/i);
    slug = match?.[1] ?? null;
  } else if (trimmed.startsWith("/")) {
    const match = trimmed.match(/^\/category\/([^/]+)\/?$/i);
    slug = match?.[1] ?? null;
  } else {
    slug = trimmed;
  }

  if (!slug) {
    return null;
  }
  try {
    slug = decodeURIComponent(slug);
  } catch {
    return null;
  }
  if (slug.length > 200 || !SLUG_PATTERN.test(slug)) {
    return null;
  }
  return slug;
}

export function parseDeliveryHobeCategoryLinks(text: string): {
  slugs: string[];
  invalid: string[];
} {
  const tokens = text
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const slugs: string[] = [];
  const seen = new Set<string>();
  const invalid: string[] = [];
  for (const token of tokens) {
    const slug = extractDeliveryHobeCategorySlug(token);
    if (!slug) {
      invalid.push(token);
      continue;
    }
    const key = slug.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      slugs.push(slug);
    }
  }
  return { slugs, invalid };
}

/** Paginated DeliveryHobe products feed URL for one category. */
export function deliveryHobeCategoryFeedUrl(
  categoryId: number,
  page: number,
  limit: number = DELIVERYHOBE_CATEGORY_FEED_LIMIT,
): string {
  const url = new URL("/v2/web/products", DELIVERYHOBE_API_ORIGIN);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("page", String(Math.max(1, page)));
  url.searchParams.set("category_id", String(categoryId));
  return url.toString();
}

type FetchLike = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/**
 * Resolve a category slug to its numeric id using DeliveryHobe's own
 * category-by-slug endpoint. Returns null when the category does not
 * exist or the API does not answer as expected.
 */
export async function resolveDeliveryHobeCategorySlug(
  slug: string,
  fetchFn: FetchLike = fetch as FetchLike,
): Promise<DeliveryHobeCategoryRef | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetchFn(
      `${DELIVERYHOBE_API_ORIGIN}/v2/categories/slug/${encodeURIComponent(slug)}`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "ZingoDelivery-WebsiteImporter/1.0",
        },
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      return null;
    }
    const data = await response.json();
    if (!isJsonObject(data)) {
      return null;
    }
    const payload = data["payload"];
    if (!isJsonObject(payload)) {
      return null;
    }
    const id = payload["id"];
    const resolvedSlug = payload["slug"];
    const name = payload["name"];
    if (
      typeof id !== "number" ||
      !Number.isInteger(id) ||
      id <= 0 ||
      typeof resolvedSlug !== "string" ||
      resolvedSlug.toLowerCase() !== slug.toLowerCase()
    ) {
      return null;
    }
    return {
      id,
      slug: resolvedSlug,
      name: typeof name === "string" && name.trim() ? name.trim() : resolvedSlug,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
