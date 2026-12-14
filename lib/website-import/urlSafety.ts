import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const BLOCKED_ADDRESSES = new BlockList();

for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  BLOCKED_ADDRESSES.addSubnet(network, prefix, "ipv4");
}

for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["2001:db8::", 32],
  ["64:ff9b::", 96],
] as const) {
  BLOCKED_ADDRESSES.addSubnet(network, prefix, "ipv6");
}

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "_gl",
  "_ga",
  "ref",
  "referrer",
]);

const UTILITY_SEGMENTS = new Set([
  "account",
  "accounts",
  "admin",
  "auth",
  "blog",
  "blogs",
  "cart",
  "checkout",
  "compare",
  "contact",
  "cookie",
  "cookies",
  "customer",
  "customers",
  "faq",
  "favorites",
  "help",
  "login",
  "logout",
  "news",
  "newsletter",
  "order",
  "orders",
  "pages",
  "password",
  "policies",
  "policy",
  "privacy",
  "register",
  "returns",
  "reviews",
  "search",
  "shipping",
  "signin",
  "signup",
  "sitemap",
  "terms",
  "track",
  "tracking",
  "wishlist",
]);

const PRODUCT_SEGMENT =
  /^(product|products|item|items|p|pd|dp|goods|listing|offer|offers)$/i;

const CATEGORY_SEGMENT =
  /^(collection|collections|category|categories|product-category|department|departments|catalog|catalogue|shop|store|range|ranges)$/i;

const IMAGE_EXTENSION = /\.(?:jpe?g|png|webp|gif|avif)(?:$|\?)/i;

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

function normaliseHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.$/, "");
}

function isBlockedAddress(address: string): boolean {
  let candidate = address.trim();

  // IPv4-mapped IPv6 (::ffff:127.0.0.1) must be checked as IPv4.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(candidate);
  if (mapped) {
    candidate = mapped[1];
  }

  const family = isIP(candidate);
  if (family === 0) {
    return true;
  }

  try {
    return BLOCKED_ADDRESSES.check(candidate, family === 4 ? "ipv4" : "ipv6");
  } catch {
    return true;
  }
}

function blockedHostname(hostname: string): boolean {
  const host = normaliseHostname(hostname);
  return (
    host === "" ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "[::]" ||
    host === "::" ||
    host === "::1"
  );
}

const HOST_CHECK_CACHE = new Map<
  string,
  { expiresAt: number; addresses: string[]; error: string | null }
>();
const HOST_CHECK_TTL_MS = 60_000;

export async function assertPublicHostname(hostname: string): Promise<void> {
  const host = normaliseHostname(hostname);
  if (blockedHostname(host)) {
    throw new UnsafeUrlError("Private or local network addresses are not allowed.");
  }

  if (isIP(host) !== 0) {
    if (isBlockedAddress(host)) {
      throw new UnsafeUrlError("Private or local network addresses are not allowed.");
    }
    return;
  }

  const cached = HOST_CHECK_CACHE.get(host);
  if (cached && cached.expiresAt > Date.now()) {
    if (cached.error) {
      throw new UnsafeUrlError(cached.error);
    }
    return;
  }

  let addresses: string[] = [];
  let error: string | null = null;

  try {
    const resolved = await lookup(host, { all: true, verbatim: true });
    addresses = resolved.map((entry) => entry.address);
  } catch {
    error = `The host "${host}" could not be resolved. Check the URL and try again.`;
  }

  if (!error && addresses.length === 0) {
    error = `The host "${host}" did not return a network address.`;
  }

  if (!error && addresses.some((address) => isBlockedAddress(address))) {
    error = "The host resolves to a private or local network address.";
  }

  HOST_CHECK_CACHE.set(host, {
    expiresAt: Date.now() + HOST_CHECK_TTL_MS,
    addresses,
    error,
  });

  if (error) {
    throw new UnsafeUrlError(error);
  }
}

export function normaliseSourceUrl(input: string): URL {
  let raw = input.trim();
  if (raw.length === 0) {
    throw new UnsafeUrlError("Enter the source website URL.");
  }
  if (raw.length > 2048) {
    throw new UnsafeUrlError("The source URL is too long.");
  }

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    raw = `https://${raw}`;
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("Enter a valid website URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only http:// and https:// websites are supported.");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError(
      "Do not put credentials in the URL. Use the authorized access fields instead.",
    );
  }
  if (
    blockedHostname(url.hostname) ||
    (isIP(normaliseHostname(url.hostname)) !== 0 &&
      isBlockedAddress(url.hostname))
  ) {
    throw new UnsafeUrlError("Private or local network addresses are not allowed.");
  }

  url.hash = "";
  return url;
}

export function isSameSite(candidate: string | URL, source: string | URL): boolean {
  try {
    const candidateUrl = candidate instanceof URL ? candidate : new URL(candidate);
    const sourceUrl = source instanceof URL ? source : new URL(source);
    const a = normaliseHostname(candidateUrl.hostname);
    const b = normaliseHostname(sourceUrl.hostname);
    return a === b || a === `www.${b}` || `www.${a}` === b;
  } catch {
    return false;
  }
}

/**
 * True when both hosts share the same registrable domain (last two
 * labels), e.g. www.shop.com and api.shop.com. Used to allow the
 * fetcher to call a source's own API subdomain (common for JS shops)
 * without opening arbitrary external hosts.
 */
export function isSameRegistrableDomain(
  candidate: string | URL,
  source: string | URL,
): boolean {
  try {
    const candidateUrl = candidate instanceof URL ? candidate : new URL(candidate);
    const sourceUrl = source instanceof URL ? source : new URL(source);
    const domainOf = (hostname: string): string => {
      const parts = normaliseHostname(hostname).split(".").filter(Boolean);
      return parts.slice(-2).join(".");
    };
    const a = domainOf(candidateUrl.hostname);
    const b = domainOf(sourceUrl.hostname);
    return a.length > 0 && a === b;
  } catch {
    return false;
  }
}

export function stripTrackingParams(url: URL): URL {
  const clean = new URL(url.toString());
  for (const key of [...clean.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) {
      clean.searchParams.delete(key);
    }
  }
  return clean;
}

export function cleanCrawlUrl(
  raw: string,
  sourceUrl: string | URL,
): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }
  if (!isSameSite(url, sourceUrl)) {
    return null;
  }
  if (url.username || url.password) {
    return null;
  }

  url.hash = "";
  const clean = stripTrackingParams(url);

  if (/\/(?:wp-admin|wp-login|xmlrpc)\b/i.test(clean.pathname)) {
    return null;
  }
  if (/\/(?:add-to-cart|logout|delete|remove)\b/i.test(clean.pathname)) {
    return null;
  }
  if (IMAGE_EXTENSION.test(clean.pathname)) {
    return null;
  }

  return clean.toString();
}

export function isUtilityPath(pathname: string): boolean {
  const segments = pathname
    .split("/")
    .map((segment) => segment.trim().toLowerCase())
    .filter(Boolean);

  if (segments.length === 0) {
    return false;
  }

  return segments.some((segment) => UTILITY_SEGMENTS.has(segment));
}

export function isLikelyProductUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  if (isUtilityPath(url.pathname)) {
    return false;
  }

  const segments = url.pathname
    .split("/")
    .map((segment) => decodeURIComponent(segment).trim().toLowerCase())
    .filter(Boolean);

  if (segments.length === 0) {
    return false;
  }

  // Query-driven shops: OpenCart product pages (?route=product/product),
  // plus the common ?product= / ?product_id= / ?item_id= patterns. The
  // OpenCart category route is product/category, deliberately excluded.
  const route = (url.searchParams.get("route") ?? "").toLowerCase();
  if (route === "product/product" || route === "product/item") {
    return true;
  }
  if (
    url.searchParams.has("product_id") ||
    url.searchParams.has("variant") ||
    url.searchParams.has("product") ||
    url.searchParams.has("item_id")
  ) {
    return true;
  }

  const hasProductMarker = segments.some((segment) =>
    PRODUCT_SEGMENT.test(segment),
  );
  if (hasProductMarker && segments.length >= 2) {
    return true;
  }

  // Composite last segments such as /shop/red-runner-product or
  // /buy/item-4821 (WooCommerce archives live under /product-category/,
  // whose last segment is the category slug and carries no keyword).
  const lastSegment = segments[segments.length - 1] ?? "";
  if (
    segments.length >= 2 &&
    segments[0] !== "product-category" &&
    /(?:product|item|goods)/.test(lastSegment)
  ) {
    return true;
  }

  if (/\.html?$/i.test(url.pathname) && segments.length >= 1) {
    return true;
  }

  if (/^\/(?:p|pd|dp)\/[^/]+/i.test(url.pathname)) {
    return true;
  }

  return false;
}

export function isLikelyCategoryUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  if (isUtilityPath(url.pathname) || isLikelyProductUrl(raw)) {
    return false;
  }

  const segments = url.pathname
    .split("/")
    .map((segment) => decodeURIComponent(segment).trim().toLowerCase())
    .filter(Boolean);

  if (segments.length === 0) {
    return true;
  }

  return segments.some((segment) => CATEGORY_SEGMENT.test(segment));
}

export function isLikelyImageUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return false;
  }

  const haystack = `${url.pathname} ${url.search}`.toLowerCase();
  if (
    /(?:logo|icon|sprite|avatar|badge|payment|placeholder|banner|emoji|flag|spinner|loader|pixel|tracking|1x1|transparent)/i.test(
      haystack,
    )
  ) {
    return false;
  }

  return IMAGE_EXTENSION.test(url.pathname) || /(?:format=|image|img|media|cdn)/i.test(haystack);
}

export function humanizeSegment(segment: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  })();

  const withoutExtension = decoded.replace(/\.(?:html?|php|aspx?)$/i, "");
  const words = withoutExtension
    .replace(/[_+]+/g, " ")
    .replace(/-+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (words.length === 0 || /^\d+$/.test(words)) {
    return "";
  }

  return words
    .split(" ")
    .slice(0, 8)
    .map((word) =>
      word.length <= 2
        ? word.toUpperCase()
        : `${word.charAt(0).toUpperCase()}${word.slice(1)}`,
    )
    .join(" ")
    .slice(0, 80);
}

/**
 * Build a human-readable category path from the URL structure. The page's own
 * breadcrumb/anchor text takes precedence when a keyword index exists.
 */
export function categoryPathFromUrl(
  raw: string,
  fallbackName: string,
): string[] {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fallbackName ? [fallbackName] : [];
  }

  const segments = url.pathname
    .split("/")
    .map((segment) => segment.trim())
    .filter(Boolean);

  const keywordIndex = segments.findIndex((segment) =>
    CATEGORY_SEGMENT.test(decodeURIComponent(segment).toLowerCase()),
  );

  const meaningful =
    keywordIndex >= 0 ? segments.slice(keywordIndex + 1) : segments;

  const names = meaningful
    .map(humanizeSegment)
    .filter((name) => name.length >= 2)
    .slice(0, 4);

  const cleanFallback = fallbackName.replace(/\s+/g, " ").trim().slice(0, 80);

  if (names.length === 0) {
    return cleanFallback ? [cleanFallback] : [];
  }

  if (cleanFallback) {
    const normalisedFallback = cleanFallback.toLowerCase();
    const last = names[names.length - 1].toLowerCase();
    if (last !== normalisedFallback && names.length === 1) {
      return [cleanFallback];
    }
  }

  return names;
}

export function normaliseTags(values: Array<string | null | undefined>): string[] {
  const tags: string[] = [];
  for (const raw of values) {
    if (!raw) {
      continue;
    }
    const tag = raw
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .slice(0, 40);
    if (tag.length >= 2 && !tags.includes(tag)) {
      tags.push(tag);
    }
    if (tags.length >= 12) {
      break;
    }
  }
  return tags;
}
