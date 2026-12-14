import { createHash } from "node:crypto";

import { load, type CheerioAPI, type Cheerio } from "cheerio";
import type { AnyNode } from "domhandler";

import type { ImportedImage } from "./types";
import { isLikelyImageUrl, humanizeSegment } from "./urlSafety";

export type JsonObject = Record<string, unknown>;

export function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function loadHtml(html: string): CheerioAPI {
  return load(html);
}

export function cleanText(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function elementText($element: Cheerio<AnyNode>): string {
  return cleanText($element.text());
}

export function metaContent($: CheerioAPI, ...keys: string[]): string | null {
  for (const key of keys) {
    const direct = $(`meta[property="${key}"], meta[name="${key}"]`)
      .first()
      .attr("content");
    if (direct && direct.trim()) {
      return cleanText(direct);
    }
  }
  return null;
}

export function linkHref($: CheerioAPI, rel: string): string | null {
  const value = $(`link[rel="${rel}"]`).first().attr("href");
  return value?.trim() || null;
}

export function extractJsonLdNodes($: CheerioAPI): JsonObject[] {
  const nodes: JsonObject[] = [];
  const seen = new Set<unknown>();

  const push = (value: unknown, depth: number): void => {
    if (depth > 12 || value === null || value === undefined) {
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        push(item, depth + 1);
      }
      return;
    }
    if (!isJsonObject(value)) {
      return;
    }
    if (seen.has(value)) {
      return;
    }
    seen.add(value);
    nodes.push(value);

    if ("@graph" in value) {
      push(value["@graph"], depth + 1);
    }
    for (const key of ["hasVariant", "isVariantOf", "itemListElement", "item"]) {
      if (key in value) {
        push(value[key], depth + 1);
      }
    }
  };

  $('script[type="application/ld+json"]').each((_, element) => {
    const raw = $(element).text().replace(/^\s*<!--/, "").replace(/-->\s*$/, "");
    if (!raw.trim()) {
      return;
    }
    try {
      push(JSON.parse(raw) as unknown, 0);
    } catch {
      // Invalid JSON-LD is common on real stores. Ignore just this block.
    }
  });

  return nodes;
}

export function jsonLdTypes(node: JsonObject): string[] {
  const value = node["@type"];
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string");
  }
  return [];
}

export function findJsonLdNodes(
  nodes: JsonObject[],
  type: string,
): JsonObject[] {
  const wanted = type.toLowerCase();
  return nodes.filter((node) =>
    jsonLdTypes(node).some((entry) => entry.toLowerCase() === wanted),
  );
}

export function jsonLdString(
  node: JsonObject,
  key: string,
): string | null {
  const value = node[key];
  if (typeof value === "string" && value.trim()) {
    return cleanText(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

export function jsonLdObject(
  node: JsonObject,
  key: string,
): JsonObject | null {
  const value = node[key];
  if (isJsonObject(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.find(isJsonObject) ?? null;
  }
  return null;
}

export function jsonLdObjects(
  node: JsonObject,
  key: string,
): JsonObject[] {
  const value = node[key];
  if (Array.isArray(value)) {
    return value.filter(isJsonObject);
  }
  return isJsonObject(value) ? [value] : [];
}

export function parsePriceValue(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value !== "string") {
    return null;
  }
  return parsePriceText(value);
}

export function parsePriceText(input: string): number | null {
  const raw = input
    .replace(/\u00a0/g, " ")
    .replace(/[^\d.,\-]/g, "")
    .trim();
  if (!raw) {
    return null;
  }

  const negative = raw.startsWith("-");
  let normalised = raw.replace(/-/g, "");

  const lastDot = normalised.lastIndexOf(".");
  const lastComma = normalised.lastIndexOf(",");

  if (lastDot >= 0 && lastComma >= 0) {
    const decimalSeparator = lastDot > lastComma ? "." : ",";
    const thousandSeparator = decimalSeparator === "." ? "," : ".";
    const parts = normalised.split(decimalSeparator);
    const decimals = parts.pop() ?? "";
    normalised = parts.join("").replaceAll(thousandSeparator, "");
    normalised = decimals.length > 0 && decimals.length <= 2
      ? `${normalised}.${decimals}`
      : `${normalised}${decimals}`;
  } else if (lastComma >= 0) {
    const parts = normalised.split(",");
    const decimals = parts.pop() ?? "";
    if (decimals.length === 1 || decimals.length === 2) {
      normalised = `${parts.join("")}.${decimals}`;
    } else {
      normalised = normalised.replaceAll(",", "");
    }
  } else if (lastDot >= 0) {
    const parts = normalised.split(".");
    if (parts.length > 2) {
      const decimals = parts.pop() ?? "";
      normalised = `${parts.join("")}.${decimals}`;
    } else if (parts.length === 2 && (parts[1] ?? "").length === 3) {
      normalised = parts.join("");
    }
  }

  const parsed = Number.parseFloat(normalised);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  return negative ? null : Math.round(parsed * 100) / 100;
}

export function parseAvailabilityValue(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const normalised = value.toLowerCase().replace(/\s+/g, "");
  if (
    normalised.includes("instock") ||
    normalised.includes("available") ||
    normalised === "yes" ||
    normalised === "true" ||
    normalised.includes("limitedavailability")
  ) {
    return "in_stock";
  }
  if (
    normalised.includes("outofstock") ||
    normalised.includes("soldout") ||
    normalised.includes("unavailable") ||
    normalised === "no" ||
    normalised === "false"
  ) {
    return "out_of_stock";
  }
  if (normalised.includes("preorder")) {
    return "preorder";
  }
  if (normalised.includes("backorder")) {
    return "backorder";
  }
  return null;
}

export function parseSrcset(value: string): string | null {
  let best: { url: string; score: number } | null = null;
  for (const candidate of value.split(",")) {
    const parts = candidate.trim().split(/\s+/);
    const url = parts[0];
    if (!url || url.startsWith("data:")) {
      continue;
    }
    const descriptor = parts[1] ?? "";
    const score = descriptor.endsWith("w")
      ? Number.parseInt(descriptor, 10) || 0
      : descriptor.endsWith("x")
        ? (Number.parseFloat(descriptor) || 1) * 1000
        : 1;
    if (!best || score > best.score) {
      best = { url, score };
    }
  }
  return best?.url ?? null;
}

function absoluteUrl(raw: string | null | undefined, base: string): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("javascript:")
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, base);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    resolved.hash = "";
    return resolved.toString();
  } catch {
    return null;
  }
}

export function resolveHttpUrl(
  raw: string | null | undefined,
  base: string,
): string | null {
  return absoluteUrl(raw, base);
}

export function htmlToPlainText(html: string): string {
  if (!html.trim()) {
    return "";
  }
  const $ = loadHtml(html);
  $("script, style, noscript, template").remove();
  return cleanText($("body").text() || $.root().text());
}

export function collectDomImageUrls(
  $: CheerioAPI,
  pageUrl: string,
  limit = 30,
): ImportedImage[] {
  const images: ImportedImage[] = [];
  const seen = new Set<string>();

  const add = (raw: string | null | undefined, alt: string | null = null): void => {
    const url = absoluteUrl(raw, pageUrl);
    if (!url || seen.has(url)) {
      return;
    }
    if (!isLikelyImageUrl(url)) {
      return;
    }
    seen.add(url);
    images.push({ url, alt: alt ? cleanText(alt).slice(0, 300) : null });
  };

  add(metaContent($, "og:image:secure_url", "og:image", "twitter:image"));
  add(linkHref($, "image_src"));

  const selectors = [
    '[itemprop="image"]',
    ".product-gallery img",
    ".product-images img",
    ".woocommerce-product-gallery img",
    '[class*="product-gallery"] img',
    '[class*="product__media"] img',
    '[class*="product-media"] img',
    '[class*="gallery"] img',
    '[class*="product"] img',
    "img[data-zoom-image]",
    "img[data-large_image]",
    "img[data-large-image]",
    "img[data-image]",
    "img[data-src]",
    "img[data-lazy-src]",
    "picture source[srcset]",
  ];

  for (const selector of selectors) {
    $(selector).each((_, element) => {
      if (images.length >= limit) {
        return false;
      }
      const node = $(element);
      const alt = node.attr("alt") ?? null;
      const width = Number(node.attr("width") ?? "");
      const height = Number(node.attr("height") ?? "");
      if (
        (Number.isFinite(width) && width > 0 && width < 80) ||
        (Number.isFinite(height) && height > 0 && height < 80)
      ) {
        return;
      }

      const candidates = [
        node.attr("data-zoom-image"),
        node.attr("data-large_image"),
        node.attr("data-large-image"),
        node.attr("data-image"),
        node.attr("data-src"),
        node.attr("data-lazy-src"),
        node.attr("content"),
        node.attr("srcset") ? parseSrcset(node.attr("srcset") ?? "") : null,
        node.attr("src"),
      ];
      for (const candidate of candidates) {
        if (candidate) {
          add(candidate, alt);
          break;
        }
      }
      return;
    });
    if (images.length >= limit) {
      break;
    }
  }

  return images;
}

export function collectImageUrlsFromJsonLd(
  nodes: JsonObject[],
  pageUrl: string,
  limit = 30,
): ImportedImage[] {
  const images: ImportedImage[] = [];
  const seen = new Set<string>();

  const add = (value: unknown): void => {
    if (images.length >= limit) {
      return;
    }
    if (typeof value === "string") {
      const resolved = absoluteUrl(value, pageUrl);
      if (resolved && !seen.has(resolved)) {
        seen.add(resolved);
        images.push({ url: resolved, alt: null });
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const entry of value) {
        add(entry);
      }
      return;
    }
    if (isJsonObject(value)) {
      add(value["url"]);
      add(value["contentUrl"]);
      add(value["image"]);
    }
  };

  for (const node of nodes) {
    const types = jsonLdTypes(node).map((entry) => entry.toLowerCase());
    if (!types.includes("product") && !types.includes("productgroup")) {
      continue;
    }
    add(node["image"]);
    if (images.length >= limit) {
      break;
    }
  }

  return images;
}

export function extractBreadcrumbNames(
  $: CheerioAPI,
  jsonLdNodes: JsonObject[],
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();

  const add = (name: string): void => {
    const clean = cleanText(name);
    if (!clean) {
      return;
    }
    const key = clean.toLowerCase();
    if (
      key === "home" ||
      key === "homepage" ||
      key === "shop" ||
      key === "store" ||
      key === "catalog" ||
      key === "all products" ||
      seen.has(key)
    ) {
      return;
    }
    seen.add(key);
    names.push(clean.slice(0, 80));
  };

  const breadcrumbNode = findJsonLdNodes(jsonLdNodes, "BreadcrumbList")[0];
  if (breadcrumbNode) {
    for (const item of jsonLdObjects(breadcrumbNode, "itemListElement")) {
      const itemObject = jsonLdObject(item, "item");
      const name =
        jsonLdString(itemObject ?? item, "name") ??
        jsonLdString(item, "name");
      if (name) {
        add(name);
      }
    }
  }

  if (names.length === 0) {
    const selectors = [
      '.breadcrumb a, .breadcrumbs a, .breadcrumb__link, [class*="breadcrumb"] a',
      'nav[aria-label*="bread" i] a',
      '[itemtype*="BreadcrumbList"] a',
    ];
    for (const selector of selectors) {
      $(selector).each((_, element) => {
        add($(element).text());
      });
      if (names.length > 0) {
        break;
      }
    }
  }

  return names.slice(0, 8);
}

export function humanizeCategoryPath(values: string[]): string[] {
  const result: string[] = [];
  for (const value of values) {
    const humanized = humanizeSegment(value);
    if (humanized && !result.includes(humanized)) {
      result.push(humanized);
    }
    if (result.length >= 5) {
      break;
    }
  }
  return result;
}

export function extractMetaKeywords($: CheerioAPI): string[] {
  const raw = metaContent($, "keywords");
  if (!raw) {
    return [];
  }
  return raw
    .split(",")
    .map((entry) => cleanText(entry))
    .filter((entry) => entry.length >= 2)
    .slice(0, 12);
}

export function hashSource(parts: Array<string | number | null | undefined>): string {
  return createHash("sha256")
    .update(parts.map((part) => String(part ?? "")).join("\u001f"))
    .digest("hex");
}

export function extractDocumentTitle($: CheerioAPI): string {
  const heading = cleanText($("h1").first().text());
  if (heading.length >= 2) {
    return heading.slice(0, 240);
  }
  const ogTitle = metaContent($, "og:title");
  if (ogTitle) {
    return ogTitle.slice(0, 240);
  }
  return cleanText($("title").text()).slice(0, 240);
}

export function extractDocumentDescription($: CheerioAPI): string | null {
  const description =
    metaContent($, "og:description", "description") ??
    cleanText($('meta[name="twitter:description"]').attr("content"));
  return description ? description.slice(0, 4000) : null;
}

export function findLongestParagraph($: CheerioAPI): string | null {
  let best = "";
  const selectors = [
    '[class*="product-description"] p',
    '[class*="product__description"] p',
    '[class*="product-details"] p',
    '[itemprop="description"]',
    ".woocommerce-product-details__short-description p",
    "main p",
    "article p",
  ];

  for (const selector of selectors) {
    $(selector).each((_, element) => {
      const text = cleanText($(element).text());
      if (text.length > best.length) {
        best = text;
      }
    });
    if (best.length >= 120) {
      break;
    }
  }

  return best.length >= 40 ? best.slice(0, 4000) : null;
}

export function anchorContext(
  $anchor: Cheerio<AnyNode>,
): { className: string; hasPrice: boolean; parentText: string } {
  const classes: string[] = [];
  let hasPrice = false;
  let parentText = "";
  let current = $anchor.parent();

  for (let depth = 0; depth < 4; depth += 1) {
    if (current.length === 0) {
      break;
    }
    const className = current.attr("class");
    if (className) {
      classes.push(className);
    }
    const text = cleanText(current.text());
    if (!parentText && text) {
      parentText = text.slice(0, 300);
    }
    if (/(?:৳|\$|€|£|₹|BDT|USD|EUR|GBP|INR)\s*\d|\d[\d.,]*\s*(?:৳|\$|€|£|₹|BDT|USD|EUR|GBP|INR)/i.test(text)) {
      hasPrice = true;
    }
    current = current.parent();
  }

  return {
    className: classes.join(" ").toLowerCase(),
    hasPrice,
    parentText,
  };
}
