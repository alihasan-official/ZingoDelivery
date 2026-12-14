import {
  cleanText,
  hashSource,
  htmlToPlainText,
  isJsonObject,
  parseAvailabilityValue,
  parsePriceValue,
  resolveHttpUrl,
  type JsonObject,
} from "./html";
import {
  humanizeSegment,
  isSameRegistrableDomain,
  normaliseTags,
} from "./urlSafety";
import type {
  ExtractedProduct,
  ImportedAttribute,
  ImportedImage,
  ImportedVariation,
  PlatformCategoryCandidate,
} from "./types";

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    return cleanText(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === 1 || value === "1" || value === "true") {
    return true;
  }
  if (value === 0 || value === "0" || value === "false") {
    return false;
  }
  return null;
}

function objectValue(value: unknown, key: string): unknown {
  return isJsonObject(value) ? value[key] : null;
}

function resolvePathName(value: string): string[] {
  return value
    .split(/\s*(?:>|›|»|\|)\s*/)
    .map((entry) => cleanText(entry))
    .filter((entry) => entry.length >= 2)
    .slice(0, 5);
}

function priceFromMinor(
  value: unknown,
  minorUnit: number,
): number | null {
  const parsed = asNumber(value);
  if (parsed === null || parsed < 0) {
    return null;
  }
  const divisor = 10 ** Math.min(Math.max(minorUnit, 0), 6);
  return Math.round((parsed / divisor) * 100) / 100;
}

function imageList(
  raw: unknown,
  baseUrl: string,
): ImportedImage[] {
  const images: ImportedImage[] = [];
  const seen = new Set<string>();

  const add = (value: unknown, alt: string | null = null): void => {
    if (images.length >= 30) {
      return;
    }
    let src: string | null = null;
    let imageAlt = alt;
    if (typeof value === "string") {
      src = resolveHttpUrl(value, baseUrl);
    } else if (isJsonObject(value)) {
      src = resolveHttpUrl(
        asString(value["src"]) ?? asString(value["url"]) ?? "",
        baseUrl,
      );
      imageAlt = asString(value["alt"]) ?? imageAlt;
    }
    if (src && !seen.has(src)) {
      seen.add(src);
      images.push({ url: src, alt: imageAlt?.slice(0, 300) ?? null });
    }
  };

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      add(entry);
    }
  } else {
    add(raw);
  }

  return images;
}

export function parseShopifyProducts(
  data: unknown,
  baseUrl: string,
  defaultCurrency: string,
): ExtractedProduct[] {
  const root = isJsonObject(data) ? data["products"] : data;
  const products: ExtractedProduct[] = [];
  const origin = new URL(baseUrl).origin;

  for (const entry of asArray(root)) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const title = asString(entry["title"]);
    if (!title) {
      continue;
    }
    const handle = asString(entry["handle"]);
    const id = asString(entry["id"]);
    const slug = handle ?? id ?? "product";
    const sourceUrl = resolveHttpUrl(`/products/${slug}`, origin);
    if (!sourceUrl) {
      continue;
    }

    const variants = asArray(entry["variants"]).filter(isJsonObject);
    const variantPrices = variants
      .map((variant) => parsePriceValue(variant["price"]))
      .filter((value): value is number => value !== null);
    const price = variantPrices.length > 0 ? Math.min(...variantPrices) : 0;
    const compareAt = Math.max(
      price,
      ...variants
        .map((variant) => parsePriceValue(variant["compare_at_price"]))
        .filter((value): value is number => value !== null),
    );

    const available = variants.some(
      (variant) => asBoolean(variant["available"]) === true,
    );
    const anyVariant = variants.length > 0;
    const availability = anyVariant
      ? available
        ? "in_stock"
        : "out_of_stock"
      : null;

    const images = imageList(entry["images"], sourceUrl);
    for (const variant of variants) {
      for (const image of imageList(variant["featured_image"], sourceUrl)) {
        if (!images.some((existing) => existing.url === image.url)) {
          images.push(image);
        }
      }
    }

    const options = asArray(entry["options"])
      .filter(isJsonObject)
      .map((option) => ({
        name: asString(option["name"]) ?? "Option",
        values: asArray(option["values"])
          .map((value) => asString(value))
          .filter((value): value is string => Boolean(value)),
      }))
      .filter((option) => option.name.toLowerCase() !== "title");

    const attributes: ImportedAttribute[] = options
      .filter((option) => option.values.length > 0)
      .map((option) => ({
        name: option.name.slice(0, 80),
        values: option.values.slice(0, 20),
      }));

    const variations: ImportedVariation[] = [];
    if (variants.length > 1 || (variants.length === 1 && asString(variants[0]["title"]) !== "Default Title")) {
      for (const variant of variants) {
        if (variations.length >= 100) {
          break;
        }
        const attributesMap: Record<string, string> = {};
        for (const key of ["option1", "option2", "option3"]) {
          const value = asString(variant[key]);
          if (value) {
            const optionName =
              options[Number.parseInt(key.slice(-1), 10) - 1]?.name ?? key;
            attributesMap[optionName] = value;
          }
        }
        const variantPrice = parsePriceValue(variant["price"]);
        const variantCompare = parsePriceValue(variant["compare_at_price"]);
        const variantImage = imageList(variant["featured_image"], sourceUrl)[0]?.url ?? null;
        variations.push({
          id: asString(variant["id"]),
          name:
            asString(variant["title"]) ??
            Object.values(attributesMap).join(" / ") ??
            `Variant ${variations.length + 1}`,
          sku: asString(variant["sku"]),
          price: variantPrice,
          compare_at_price:
            variantCompare !== null && variantPrice !== null && variantCompare > variantPrice
              ? variantCompare
              : null,
          availability:
            asBoolean(variant["available"]) === false
              ? "out_of_stock"
              : "in_stock",
          attributes: attributesMap,
          image_url: variantImage,
        });
      }
    }

    const tagsRaw = entry["tags"];
    const tagValues =
      typeof tagsRaw === "string"
        ? tagsRaw.split(",").map((tag) => cleanText(tag))
        : asArray(tagsRaw)
            .map((tag) => asString(tag))
            .filter((tag): tag is string => Boolean(tag));

    const productType = asString(entry["product_type"]) ?? "";
    const categoryPath = resolvePathName(productType);
    const descriptionHtml = asString(entry["body_html"]);
    const description = descriptionHtml
      ? htmlToPlainText(descriptionHtml).slice(0, 4000)
      : null;
    const vendor = asString(entry["vendor"]);
    const sku = asString(variants[0]?.["sku"]);

    products.push({
      sourceUrl,
      externalId: id ? `shopify:${id}` : null,
      primaryCategoryExternalId: null,
      name: title.slice(0, 240),
      description,
      brand: vendor && vendor.toLowerCase() !== "default" ? vendor.slice(0, 120) : null,
      sku: sku?.slice(0, 160) ?? null,
      price,
      compareAtPrice:
        compareAt > price ? Math.round(compareAt * 100) / 100 : null,
      currency: defaultCurrency.toUpperCase(),
      availability,
      tags: normaliseTags(tagValues),
      collections: categoryPath,
      categoryPath,
      images: images.slice(0, 30),
      attributes,
      variations,
      sourceHash: hashSource([
        title,
        description,
        vendor,
        sku,
        price,
        compareAt,
        availability,
        images.map((image) => image.url).join(","),
        JSON.stringify(variations),
      ]),
    });
  }

  return products;
}

export function parseShopifyCollections(
  data: unknown,
  baseUrl: string,
): PlatformCategoryCandidate[] {
  const root = isJsonObject(data) ? data["collections"] : data;
  const origin = new URL(baseUrl).origin;
  const categories: PlatformCategoryCandidate[] = [];

  for (const entry of asArray(root)) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const title = asString(entry["title"]);
    const handle = asString(entry["handle"]);
    if (!title || !handle) {
      continue;
    }
    categories.push({
      externalId: `shopify:${asString(entry["id"]) ?? handle}`,
      name: title.slice(0, 80),
      sourceUrl: resolveHttpUrl(`/collections/${handle}`, origin),
      imageUrl: resolveHttpUrl(
        asString(objectValue(entry["image"], "src")) ?? "",
        origin,
      ),
      description: asString(entry["body_html"])
        ? htmlToPlainText(asString(entry["body_html"]) ?? "").slice(0, 1000)
        : null,
      parentExternalId: null,
      productCount: Math.max(
        0,
        Math.trunc(asNumber(entry["products_count"]) ?? 0),
      ),
    });
  }

  return categories;
}

export function parseWooProducts(
  data: unknown,
  baseUrl: string,
  defaultCurrency: string,
): ExtractedProduct[] {
  const products: ExtractedProduct[] = [];
  const origin = new URL(baseUrl).origin;

  for (const entry of asArray(data)) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const name = asString(entry["name"]);
    if (!name) {
      continue;
    }

    const prices: JsonObject = isJsonObject(entry["prices"])
      ? entry["prices"]
      : {};
    const minorUnit = Math.trunc(asNumber(prices["currency_minor_unit"]) ?? 0);
    const currency =
      asString(prices["currency_code"]) ?? defaultCurrency.toUpperCase();
    const currentPrice =
      priceFromMinor(prices["price"], minorUnit) ??
      priceFromMinor(prices["sale_price"], minorUnit) ??
      priceFromMinor(prices["regular_price"], minorUnit) ??
      0;
    const regularPrice =
      priceFromMinor(prices["regular_price"], minorUnit) ??
      currentPrice;

    const categories = asArray(entry["categories"]).filter(isJsonObject);
    const categoryNames = categories
      .map((category) => asString(category["name"]))
      .filter((value): value is string => Boolean(value));
    const primaryCategoryId = categories[0]
      ? asString(categories[0]["id"])
      : null;
    const primaryCategoryExternalId = primaryCategoryId
      ? `woo:${primaryCategoryId}`
      : null;

    const images = imageList(entry["images"], origin);
    const attributes: ImportedAttribute[] = [];
    for (const attribute of asArray(entry["attributes"]).filter(isJsonObject)) {
      const attributeName = asString(attribute["name"]);
      const values = asArray(attribute["terms"])
        .map((term) => asString(objectValue(term, "name")) ?? asString(term))
        .filter((value): value is string => Boolean(value));
      if (attributeName && values.length > 0) {
        attributes.push({
          name: attributeName.slice(0, 80),
          values: values.slice(0, 20),
        });
      }
    }

    const variations: ImportedVariation[] = [];
    for (const variation of asArray(entry["variations"]).filter(isJsonObject)) {
      if (variations.length >= 100) {
        break;
      }
      const attributeMap: Record<string, string> = {};
      for (const attribute of asArray(variation["attributes"]).filter(isJsonObject)) {
        const attributeName = asString(attribute["name"]);
        const attributeValue = asString(attribute["value"]);
        if (attributeName && attributeValue) {
          attributeMap[attributeName] = attributeValue;
        }
      }
      variations.push({
        id: asString(variation["id"]),
        name: Object.values(attributeMap).join(" / ") || `Variant ${variations.length + 1}`,
        sku: null,
        price: null,
        compare_at_price: null,
        availability: null,
        attributes: attributeMap,
        image_url: null,
      });
    }

    const tags = asArray(entry["tags"])
      .map((tag) => asString(objectValue(tag, "name")) ?? asString(tag))
      .filter((value): value is string => Boolean(value));

    const permalink = asString(entry["permalink"]);
    const sourceUrl =
      resolveHttpUrl(permalink ?? "", origin) ??
      resolveHttpUrl(`/product/${asString(entry["slug"]) ?? ""}`, origin);
    if (!sourceUrl) {
      continue;
    }

    const description = [
      asString(entry["description"]),
      asString(entry["short_description"]),
    ]
      .filter((value): value is string => Boolean(value))
      .map((value) => htmlToPlainText(value))
      .find((value) => value.length > 0);

    const inStock = asBoolean(entry["is_in_stock"]);

    products.push({
      sourceUrl,
      externalId: entry["id"] !== undefined ? `woo:${asString(entry["id"]) ?? ""}` : null,
      primaryCategoryExternalId,
      name: name.slice(0, 240),
      description: description ? description.slice(0, 4000) : null,
      brand: null,
      sku: asString(entry["sku"])?.slice(0, 160) ?? null,
      price: currentPrice,
      compareAtPrice:
        regularPrice > currentPrice
          ? Math.round(regularPrice * 100) / 100
          : null,
      currency: currency.toUpperCase(),
      availability:
        inStock === null ? null : inStock ? "in_stock" : "out_of_stock",
      tags: normaliseTags(tags),
      collections: normaliseTags(categoryNames),
      categoryPath: (categoryNames[0] ? resolvePathName(categoryNames[0]) : []),
      images: images.slice(0, 30),
      attributes,
      variations,
      sourceHash: hashSource([
        name,
        description,
        currentPrice,
        regularPrice,
        inStock === null ? null : inStock ? 1 : 0,
        images.map((image) => image.url).join(","),
        JSON.stringify(variations),
      ]),
    });
  }

  return products;
}

export function parseWooCategories(
  data: unknown,
): PlatformCategoryCandidate[] {
  const categories: PlatformCategoryCandidate[] = [];

  for (const entry of asArray(data)) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const name = asString(entry["name"]);
    if (!name) {
      continue;
    }
    const id = asString(entry["id"]);
    const parent = asString(entry["parent"]);
    const image = isJsonObject(entry["image"]) ? entry["image"] : null;

    categories.push({
      externalId: id ? `woo:${id}` : `woo:${humanizeSegment(name)}`,
      name: name.slice(0, 80),
      sourceUrl: asString(entry["permalink"]) ?? asString(entry["link"]),
      imageUrl: image ? asString(image["src"]) : null,
      description: asString(entry["description"])
        ? htmlToPlainText(asString(entry["description"]) ?? "").slice(0, 1000)
        : null,
      parentExternalId: parent && parent !== "0" ? `woo:${parent}` : null,
      productCount: Math.max(0, Math.trunc(asNumber(entry["count"]) ?? 0)),
    });
  }

  return categories;
}

/**
 * WooCommerce classic REST API (`/wp-json/wp/v2/product`) products — the
 * fallback for stores with the Store API disabled or blocked. Shape:
 * title/content/excerpt are {rendered} objects, prices are major-unit
 * strings, images are {src, alt}, attributes carry option values.
 */
export function parseWpRestProducts(
  data: unknown,
  baseUrl: string,
  defaultCurrency: string,
): ExtractedProduct[] {
  const products: ExtractedProduct[] = [];
  const origin = new URL(baseUrl).origin;

  for (const entry of asArray(data)) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const titleRaw = isJsonObject(entry["title"])
      ? asString(entry["title"]["rendered"])
      : asString(entry["title"]);
    const name = titleRaw ? htmlToPlainText(titleRaw) : null;
    if (!name) {
      continue;
    }

    const sourceUrl =
      resolveHttpUrl(asString(entry["link"]) ?? "", origin) ??
      resolveHttpUrl(`/product/${asString(entry["slug"]) ?? ""}`, origin);
    if (!sourceUrl) {
      continue;
    }

    const regularPrice = parsePriceValue(entry["regular_price"]);
    const salePrice = parsePriceValue(entry["sale_price"]);
    const currentPrice =
      parsePriceValue(entry["price"]) ?? salePrice ?? regularPrice ?? 0;

    const categories = asArray(entry["categories"]).filter(isJsonObject);
    const categoryNames = categories
      .map((category) => asString(category["name"]))
      .filter((value): value is string => Boolean(value));
    const primaryCategoryId = categories[0]
      ? asString(categories[0]["id"])
      : null;

    const images = imageList(entry["images"], origin);
    const embedded = entry["_embedded"];
    const featuredMedia = isJsonObject(embedded)
      ? asArray(embedded["wp:featuredmedia"]).find(isJsonObject)
      : undefined;
    const featuredSrc = featuredMedia
      ? asString(featuredMedia["source_url"])
      : null;
    if (featuredSrc) {
      for (const image of imageList(featuredSrc, origin)) {
        if (!images.some((existing) => existing.url === image.url)) {
          images.unshift(image);
        }
      }
    }

    const attributes: ImportedAttribute[] = [];
    for (const attribute of asArray(entry["attributes"]).filter(isJsonObject)) {
      const attributeName = asString(attribute["name"]);
      const values = asArray(attribute["options"])
        .map(
          (option) =>
            asString(option) ??
            (isJsonObject(option) ? asString(option["name"]) : null),
        )
        .filter((value): value is string => Boolean(value));
      if (attributeName && values.length > 0) {
        attributes.push({
          name: attributeName.slice(0, 80),
          values: values.slice(0, 20),
        });
      }
    }

    const renderedText = (key: string): string | null => {
      const field = entry[key];
      const raw = isJsonObject(field)
        ? asString(field["rendered"])
        : asString(field);
      if (!raw) {
        return null;
      }
      const text = htmlToPlainText(raw);
      return text.length > 0 ? text : null;
    };
    const description =
      renderedText("content") ?? renderedText("excerpt");

    const tags = asArray(entry["tags"])
      .map((tag) =>
        isJsonObject(tag) ? asString(tag["name"]) : asString(tag),
      )
      .filter((value): value is string => Boolean(value));

    const availability = parseAvailabilityValue(
      asString(entry["stock_status"]) ?? "",
    );

    products.push({
      sourceUrl,
      externalId:
        entry["id"] !== undefined ? `woo-wp:${asString(entry["id"]) ?? ""}` : null,
      primaryCategoryExternalId: primaryCategoryId
        ? `woo-wp:${primaryCategoryId}`
        : null,
      name: name.slice(0, 240),
      description: description ? description.slice(0, 4000) : null,
      brand: null,
      sku: asString(entry["sku"])?.slice(0, 160) ?? null,
      price: Math.round(currentPrice * 100) / 100,
      compareAtPrice:
        regularPrice !== null && regularPrice > currentPrice
          ? Math.round(regularPrice * 100) / 100
          : null,
      currency: defaultCurrency.toUpperCase(),
      availability,
      tags: normaliseTags(tags),
      collections: normaliseTags(categoryNames),
      categoryPath: categoryNames[0] ? resolvePathName(categoryNames[0]) : [],
      images: images.slice(0, 30),
      attributes,
      variations: [],
      sourceHash: hashSource([
        name,
        description,
        currentPrice,
        regularPrice,
        availability,
        images.map((image) => image.url).join(","),
      ]),
    });
  }

  return products;
}

/**
 * Finds candidate API base URLs embedded in page/bundle text: direct
 * api.* hosts and common config keys (baseUrl, apiBaseUrl,
 * NEXT_PUBLIC_*_API). Only same-registrable-domain hosts qualify, so a
 * source's own API subdomain is allowed but third parties are not.
 */
export function findApiBaseCandidates(
  text: string,
  sourceUrl: string,
): string[] {
  const candidates = new Set<string>();
  const patterns = [
    /https?:\/\/api\.[a-z0-9.-]+/gi,
    /\bbaseurl\s*[:=]\s*["'](https?:\/\/[^"']+)["']/gi,
    /\bapibaseurl\s*[:=]\s*["'](https?:\/\/[^"']+)["']/gi,
    /\bapiurl\s*[:=]\s*["'](https?:\/\/[^"']+)["']/gi,
    /\bnext_public_[a-z0-9_]*api[a-z0-9_]*\s*[:=]\s*["'](https?:\/\/[^"']+)["']/gi,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const raw = match[1] ?? match[0];
      try {
        const url = new URL(raw);
        if (
          url.protocol !== "http:" &&
          url.protocol !== "https:"
        ) {
          continue;
        }
        url.pathname = "";
        url.search = "";
        if (isSameRegistrableDomain(url, sourceUrl)) {
          candidates.add(url.origin);
        }
      } catch {
        // Not a usable URL; ignore this match.
      }
    }
  }
  return [...candidates];
}

function findProductList(data: unknown): unknown[] {
  if (Array.isArray(data)) {
    return data;
  }
  if (!isJsonObject(data)) {
    return [];
  }
  const keys = ["payload", "products", "data", "items", "results", "catalog"];
  for (const key of keys) {
    const value = data[key];
    if (Array.isArray(value)) {
      return value;
    }
    if (isJsonObject(value)) {
      const nested = findProductList(value);
      if (nested.length > 0) {
        return nested;
      }
    }
  }
  return [];
}

/**
 * Raw number of product records in a generic API payload, before any
 * filtering. Pagination decisions must use this: a full upstream page
 * whose rows partially fail validation still means another page exists.
 */
export function genericApiRawProductCount(data: unknown): number {
  return findProductList(data).length;
}

/** Total catalogue size reported by APIs that expose one (meta.count etc.). */
export function genericApiTotalCount(data: unknown): number | null {
  if (!isJsonObject(data)) {
    return null;
  }
  const readTotal = (record: JsonObject): number | null => {
    for (const key of ["count", "total", "total_count", "totalCount"]) {
      const value = record[key];
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        return value;
      }
    }
    return null;
  };
  const meta = data["meta"];
  if (isJsonObject(meta)) {
    const total = readTotal(meta);
    if (total !== null) {
      return total;
    }
  }
  return readTotal(data);
}

function genericImageUrls(entry: JsonObject, apiOrigin: string): ImportedImage[] {
  const images: ImportedImage[] = [];
  const seen = new Set<string>();
  const add = (value: unknown): void => {
    if (typeof value !== "string" || !value.trim()) {
      return;
    }
    const resolved = resolveHttpUrl(value, apiOrigin);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      images.push({ url: resolved, alt: null });
    }
  };

  const fromObject = (value: JsonObject): void => {
    // One entry per image object: prefer its largest rendition instead of
    // downloading thumb/mobile/full variants of the same picture.
    for (const key of ["full", "src", "url", "source_url", "mobile", "thumb", "thumbnail"]) {
      const before = images.length;
      add(value[key]);
      if (images.length > before) {
        break;
      }
    }
  };

  for (const key of ["images", "media", "photos", "gallery"]) {
    const value = entry[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string") {
          add(item);
        } else if (isJsonObject(item)) {
          fromObject(item);
        }
      }
    } else if (isJsonObject(value)) {
      fromObject(value);
    } else if (typeof value === "string") {
      add(value);
    }
  }
  add(entry["image_url"]);
  add(entry["imageUrl"]);
  add(entry["image"]);
  add(entry["thumbnail"]);
  add(entry["featured_image"]);

  return images.slice(0, 30);
}

function stripLayerSuffix(name: string): string {
  return cleanText(name.replace(/\s*\(\d+(?:st|nd|rd|th)\s+layer\)$/i, ""));
}

function genericCategoryPath(entry: JsonObject): string[] {
  const categories = asArray(entry["categories"]);
  const named = categories
    .map((category) => {
      if (typeof category === "string") {
        return { name: category, parentName: null as string | null };
      }
      if (isJsonObject(category)) {
        const name = asString(category["name"]) ?? asString(category["title"]);
        const parent = category["parent"];
        const parentName = isJsonObject(parent)
          ? asString(parent["name"]) ?? asString(parent["title"])
          : asString(parent);
        return { name, parentName };
      }
      return { name: null, parentName: null };
    })
    .filter(
      (category): category is { name: string; parentName: string | null } =>
        Boolean(category.name),
    );

  if (named.length > 0) {
    const leaf =
      [...named].reverse().find((category) => category.parentName) ??
      named[named.length - 1];
    if (leaf) {
      const path = leaf.parentName
        ? [stripLayerSuffix(leaf.parentName), stripLayerSuffix(leaf.name)]
        : [stripLayerSuffix(leaf.name)];
      return path.filter((part, index, list) => part && list.indexOf(part) === index);
    }
  }

  const singular = entry["category"];
  if (typeof singular === "string" && singular.trim()) {
    return [cleanText(singular)];
  }
  if (isJsonObject(singular)) {
    const name = asString(singular["name"]) ?? asString(singular["title"]);
    if (name) {
      return [cleanText(name)];
    }
  }
  const flat =
    asString(entry["category_name"]) ??
    asString(entry["categoryName"]) ??
    asString(entry["category_title"]);
  return flat ? [cleanText(flat)] : [];
}

/**
 * Generic JSON catalogue parser for custom JS storefront APIs
 * (e.g. DeliveryHobe's `/v2/web/products`). Field aliases cover the
 * common shapes; `v2` style uses the storefront's `{origin}/product/{id}`
 * product URL pattern, other styles prefer an explicit entry URL.
 */
export function parseGenericApiProducts(
  data: unknown,
  options: {
    apiBaseUrl: string;
    sourceOrigin: string;
    style: "v2" | "generic";
    defaultCurrency: string;
  },
): ExtractedProduct[] {
  const products: ExtractedProduct[] = [];
  const apiOrigin = new URL(options.apiBaseUrl).origin;
  const sourceOrigin = new URL(options.sourceOrigin).origin;

  for (const entry of findProductList(data)) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const name =
      asString(entry["name"]) ??
      asString(entry["title"]) ??
      asString(entry["product_name"]) ??
      asString(entry["productName"]);
    if (!name) {
      continue;
    }

    const idValue = entry["id"];
    const id =
      typeof idValue === "number" || typeof idValue === "string"
        ? String(idValue)
        : null;
    const slug = asString(entry["slug"]);

    const explicitUrl =
      asString(entry["url"]) ??
      asString(entry["link"]) ??
      asString(entry["permalink"]) ??
      asString(entry["href"]);
    let sourceUrl: string | null = explicitUrl
      ? resolveHttpUrl(explicitUrl, sourceOrigin)
      : null;
    if (!sourceUrl && options.style === "v2" && id) {
      sourceUrl = resolveHttpUrl(`/product/${id}`, sourceOrigin);
    }
    if (!sourceUrl && slug) {
      sourceUrl = resolveHttpUrl(`/products/${slug}`, sourceOrigin);
    }
    if (!sourceUrl && id) {
      sourceUrl = resolveHttpUrl(`/product/${id}`, sourceOrigin);
    }
    if (!sourceUrl) {
      continue;
    }

    const selling = parsePriceValue(entry["selling_price"]);
    const discounted = parsePriceValue(entry["discounted_price"]);
    const current =
      discounted !== null && discounted > 0
        ? discounted
        : selling ??
          parsePriceValue(entry["sale_price"]) ??
          parsePriceValue(entry["price"]) ??
          parsePriceValue(entry["final_price"]) ??
          parsePriceValue(entry["current_price"]) ??
          parsePriceValue(entry["amount"]) ??
          0;
    const compareCandidate =
      parsePriceValue(entry["mrp"]) ??
      parsePriceValue(entry["compare_at_price"]) ??
      parsePriceValue(entry["regular_price"]) ??
      parsePriceValue(entry["comparePrice"]) ??
      parsePriceValue(entry["original_price"]);
    const compareAtPrice =
      compareCandidate !== null && compareCandidate > current
        ? Math.round(compareCandidate * 100) / 100
        : null;

    const descriptionRaw =
      asString(entry["long_description"]) ??
      asString(entry["description"]) ??
      asString(entry["short_description"]);
    const description = descriptionRaw
      ? htmlToPlainText(descriptionRaw).slice(0, 4000) || null
      : null;

    const tagsRaw = entry["tags"];
    const tags = Array.isArray(tagsRaw)
      ? tagsRaw.map((tag) =>
          typeof tag === "string"
            ? tag
            : isJsonObject(tag)
              ? asString(tag["name"])
              : null,
        )
      : typeof tagsRaw === "string"
        ? tagsRaw.split(",")
        : [];

    let availability =
      parseAvailabilityValue(asString(entry["stock_status"]) ?? "") ??
      parseAvailabilityValue(asString(entry["availability"]) ?? "") ??
      parseAvailabilityValue(entry["product_status"]);
    if (entry["is_available_now"] === false) {
      availability = "out_of_stock";
    } else if (entry["is_available_now"] === true && !availability) {
      availability = "in_stock";
    } else if (entry["in_stock"] === false) {
      availability = "out_of_stock";
    }

    const categoryPath = genericCategoryPath(entry);
    const images = genericImageUrls(entry, apiOrigin);
    const currencyRaw =
      asString(entry["currency"]) ??
      asString(entry["currency_code"]) ??
      asString(entry["currencyCode"]);
    const sku = asString(entry["sku"]) ?? asString(entry["code"]);

    products.push({
      sourceUrl,
      externalId: id ? `api:${id}` : sku ? `api-sku:${sku}` : null,
      primaryCategoryExternalId: null,
      name: name.slice(0, 240),
      description,
      brand: asString(entry["brand"])?.slice(0, 120) ?? null,
      sku: sku ? sku.slice(0, 160) : null,
      price: Math.round(current * 100) / 100,
      compareAtPrice,
      currency: (currencyRaw ?? options.defaultCurrency ?? "BDT")
        .toUpperCase()
        .slice(0, 8),
      availability,
      tags: normaliseTags(
        tags.filter((tag): tag is string => Boolean(tag)),
      ),
      collections: normaliseTags(categoryPath),
      categoryPath,
      images,
      attributes: [],
      variations: [],
      sourceHash: hashSource([
        name,
        description,
        current,
        compareAtPrice,
        availability,
        images.map((image) => image.url).join(","),
      ]),
    });
  }

  return products;
}

export function detectPlatform(html: string): string | null {
  const lower = html.toLowerCase();
  if (
    lower.includes("cdn.shopify.com") ||
    /shopify/i.test(lower.slice(0, 200_000))
  ) {
    return "shopify";
  }
  if (
    lower.includes("woocommerce") ||
    lower.includes("wp-content/plugins/woocommerce")
  ) {
    return "woocommerce";
  }
  return null;
}
