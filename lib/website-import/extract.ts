import { load, type Cheerio, type CheerioAPI } from "cheerio";
import type { AnyNode } from "domhandler";

import {
  anchorContext,
  cleanText,
  collectAllPageImages,
  collectDomImageUrls,
  collectImageUrlsFromJsonLd,
  embeddedProductCandidates,
  extractBreadcrumbNames,
  extractDocumentDescription,
  extractDocumentTitle,
  extractJsonLdNodes,
  extractMetaKeywords,
  extractQuotedPathStrings,
  findJsonLdNodes,
  findLongestParagraph,
  hashSource,
  htmlToPlainText,
  isJsonObject,
  jsonLdObject,
  jsonLdString,
  jsonLdTypes,
  loadHtml,
  metaContent,
  parseAvailabilityValue,
  parsePriceText,
  parsePriceValue,
  parseSrcset,
  resolveHttpUrl,
  upgradeSizedImageUrl,
  type JsonObject,
} from "./html";
import {
  categoryPathFromUrl,
  cleanCrawlUrl,
  isLikelyCategoryUrl,
  isLikelyProductUrl,
  isUtilityPath,
  normaliseTags,
} from "./urlSafety";
import type {
  CatalogueCategoryLink,
  CataloguePageParse,
  CatalogueProductCard,
  CatalogueProductLink,
  ExtractedProduct,
  ImportedAttribute,
  ImportedImage,
  ImportedVariation,
  SitemapContent,
} from "./types";

const MAX_IMAGES = 30;
const MAX_ATTRIBUTES = 24;
const MAX_VARIATIONS = 100;

type ProductExtractOptions = {
  defaultCurrency: string;
};

type PriceInfo = {
  price: number | null;
  compareAtPrice: number | null;
  currency: string | null;
  availability: string | null;
};

function offerNodesFromProduct(product: JsonObject): JsonObject[] {
  const offers = product["offers"];
  const nodes: JsonObject[] = [];

  const add = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) {
        add(item);
      }
      return;
    }
    if (isJsonObject(value)) {
      nodes.push(value);
      if ("offers" in value) {
        add(value["offers"]);
      }
    }
  };

  add(offers);
  return nodes;
}

function variantNodes(product: JsonObject): JsonObject[] {
  const variants: JsonObject[] = [];
  const seen = new Set<JsonObject>();

  const add = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) {
        add(item);
      }
      return;
    }
    if (!isJsonObject(value) || seen.has(value)) {
      return;
    }
    const types = jsonLdTypes(value).map((entry) => entry.toLowerCase());
    if (
      types.includes("product") ||
      types.includes("individualproduct") ||
      "offers" in value
    ) {
      seen.add(value);
      variants.push(value);
    }
  };

  add(product["hasVariant"]);
  const parent = jsonLdObject(product, "isVariantOf");
  if (parent) {
    add(parent["hasVariant"]);
  }
  return variants;
}

function priceInfoFromNode(node: JsonObject): PriceInfo {
  const offers = offerNodesFromProduct(node);
  let currency: string | null = null;
  let availability: string | null = null;
  let lowest: number | null = null;
  let highest: number | null = null;
  let anyInStock = false;
  let anyOutOfStock = false;

  for (const offer of offers) {
    const offerCurrency = jsonLdString(offer, "priceCurrency");
    if (offerCurrency) {
      currency = offerCurrency.toUpperCase();
    }

    const offerAvailability =
      jsonLdString(offer, "availability") ??
      (isJsonObject(offer["availability"])
        ? jsonLdString(offer["availability"], "name")
        : null);
    const parsedAvailability = parseAvailabilityValue(offerAvailability);
    if (parsedAvailability) {
      availability = parsedAvailability;
      if (parsedAvailability === "in_stock") {
        anyInStock = true;
      } else if (parsedAvailability === "out_of_stock") {
        anyOutOfStock = true;
      }
    }

    const spec = offer["priceSpecification"];
    const values = [
      offer["price"],
      offer["lowPrice"],
      offer["highPrice"],
      isJsonObject(spec) ? spec["price"] : null,
    ];
    for (const value of values) {
      const parsed = parsePriceValue(value);
      if (parsed === null) {
        continue;
      }
      if (lowest === null || parsed < lowest) {
        lowest = parsed;
      }
      if (highest === null || parsed > highest) {
        highest = parsed;
      }
    }

    const high = parsePriceValue(offer["highPrice"]);
    if (high !== null && (highest === null || high > highest)) {
      highest = high;
    }
  }

  if (anyInStock) {
    availability = "in_stock";
  } else if (anyOutOfStock) {
    availability = "out_of_stock";
  }

  return {
    price: lowest,
    compareAtPrice:
      highest !== null && lowest !== null && highest > lowest ? highest : null,
    currency,
    availability,
  };
}

function categoryValues(product: JsonObject): string[] {
  const raw = product["category"];
  const values: string[] = [];

  const add = (value: unknown): void => {
    if (typeof value === "string") {
      for (const part of value.split(/\s*(?:>|›|»|\|)\s*/)) {
        const clean = cleanText(part);
        if (clean) {
          values.push(clean);
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const entry of value) {
        add(entry);
      }
    }
  };

  add(raw);
  return values.slice(0, 5);
}

function attributeNodes(source: JsonObject): ImportedAttribute[] {
  const attributes: ImportedAttribute[] = [];

  const addProperty = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) {
        addProperty(item);
      }
      return;
    }
    if (!isJsonObject(value)) {
      return;
    }
    const name = cleanText(
      jsonLdString(value, "name") ?? jsonLdString(value, "propertyID") ?? "",
    );
    const rawValue = value["value"] ?? value["description"];
    const values: string[] = [];
    if (typeof rawValue === "string" || typeof rawValue === "number") {
      values.push(cleanText(String(rawValue)));
    } else if (Array.isArray(rawValue)) {
      for (const entry of rawValue) {
        if (typeof entry === "string" || typeof entry === "number") {
          values.push(cleanText(String(entry)));
        }
      }
    }
    if (name && values.some(Boolean)) {
      attributes.push({
        name: name.slice(0, 80),
        values: values.filter(Boolean).slice(0, 20).map((entry) => entry.slice(0, 200)),
      });
    }
  };

  addProperty(source["additionalProperty"]);
  return attributes;
}

function mergeAttributes(
  target: ImportedAttribute[],
  incoming: ImportedAttribute[],
): ImportedAttribute[] {
  for (const attribute of incoming) {
    if (target.length >= MAX_ATTRIBUTES) {
      break;
    }
    const existing = target.find(
      (entry) => entry.name.toLowerCase() === attribute.name.toLowerCase(),
    );
    if (existing) {
      for (const value of attribute.values) {
        if (!existing.values.includes(value)) {
          existing.values.push(value);
        }
      }
    } else {
      target.push(attribute);
    }
  }
  return target;
}

function variationsFromJsonLd(
  product: JsonObject,
  pageUrl: string,
): ImportedVariation[] {
  const variants = variantNodes(product);
  const variations: ImportedVariation[] = [];
  const seen = new Set<string>();

  for (const variant of variants) {
    if (variations.length >= MAX_VARIATIONS) {
      break;
    }
    const attributes = attributeNodes(variant);
    const price = priceInfoFromNode(variant);
    const sku = jsonLdString(variant, "sku") ?? jsonLdString(variant, "mpn");
    const variantName =
      jsonLdString(variant, "name") ??
      attributes
        .flatMap((attribute) => attribute.values)
        .join(" / ")
        .slice(0, 120);

    const key = `${sku ?? ""}|${variantName ?? ""}`;
    if (seen.has(key) || (!sku && !variantName && price.price === null)) {
      continue;
    }
    seen.add(key);

    const attributeMap: Record<string, string> = {};
    for (const attribute of attributes) {
      if (attribute.values[0]) {
        attributeMap[attribute.name] = attribute.values[0];
      }
    }

    const imageValues = collectImageUrlsFromJsonLd([variant], pageUrl, 1);
    const imageUrl = imageValues[0]?.url ?? null;

    variations.push({
      id: jsonLdString(variant, "productID"),
      name: variantName || `Variant ${variations.length + 1}`,
      sku: sku ? sku.slice(0, 120) : null,
      price: price.price,
      compare_at_price: price.compareAtPrice,
      availability: price.availability,
      attributes: attributeMap,
      image_url: imageUrl,
    });
  }

  return variations;
}

function domAttributeValues($: CheerioAPI): { attributes: ImportedAttribute[]; variationHints: ImportedAttribute[] } {
  const attributes: ImportedAttribute[] = [];
  const variationHints: ImportedAttribute[] = [];
  const seen = new Set<string>();

  const push = (
    target: ImportedAttribute[],
    name: string,
    values: string[],
  ): void => {
    const clean = name.replace(/\s+/g, " ").trim().slice(0, 80);
    const cleanValues = values
      .map((value) => value.replace(/\s+/g, " ").trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 20);
    if (clean.length < 2 || cleanValues.length === 0) {
      return;
    }
    const key = `${clean.toLowerCase()}|${cleanValues.join("|").toLowerCase()}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    target.push({ name: clean, values: cleanValues });
  };

  const selectors = [
    '[class*="specification"] tr',
    '[class*="product-attributes"] tr',
    '[class*="product-specs"] tr',
    '[class*="additional-information"] tr',
    "table[class*='spec'] tr",
  ];

  for (const selector of selectors) {
    $(selector).each((_, element) => {
      if (attributes.length >= MAX_ATTRIBUTES) {
        return false;
      }
      const cells = $(element).find("th, td");
      if (cells.length < 2) {
        return;
      }
      const name = cleanText($(cells[0]).text());
      const value = cleanText($(cells[1]).text());
      if (name && value) {
        push(attributes, name, [value]);
      }
      return;
    });
  }

  $("dl").each((_, element) => {
    if (attributes.length >= MAX_ATTRIBUTES) {
      return false;
    }
    const terms = $(element).children("dt");
    const definitions = $(element).children("dd");
    for (let index = 0; index < terms.length; index += 1) {
      const name = cleanText($(terms[index]).text());
      const value = cleanText($(definitions[index]).text());
      if (name && value) {
        push(attributes, name, [value]);
      }
    }
    return;
  });

  const productScope = $(
    '.product, [class*="product-detail"], [class*="product__"], form[class*="product"], [itemtype*="Product"]',
  ).first();

  (productScope.length > 0 ? productScope.find("select") : $("select")).each(
    (_, element) => {
      if (variationHints.length >= 10) {
        return false;
      }
      const node = $(element);
      const id = node.attr("id");
      const name = cleanText(
        (id ? $(`label[for="${id}"]`).first().text() : "") ||
          node.attr("aria-label") ||
          node.attr("name") ||
          node.attr("data-attribute-name") ||
          node.attr("id") ||
          "",
      );
      if (/quantity|qty|rating|sort|filter|page/i.test(name)) {
        return;
      }
      const values: string[] = [];
      node.find("option").each((__, option) => {
        const value = cleanText($(option).text());
        if (value && !/choose|select|option/i.test(value)) {
          values.push(value);
        }
      });
      if (values.length >= 2) {
        push(variationHints, name || "Option", values);
      }
      return;
    },
  );

  return { attributes, variationHints };
}

function domPrice($: CheerioAPI): PriceInfo {
  const metaPrice =
    metaContent($, "product:price:amount", "og:price:amount") ??
    $('meta[property="product:price:amount"]').attr("content") ??
    null;
  const metaCurrency =
    metaContent($, "product:price:currency", "og:price:currency") ?? null;
  const metaAvailability = metaContent($, "product:availability", "og:availability");

  let price = metaPrice ? parsePriceText(metaPrice) : null;
  let compareAtPrice: number | null = null;

  if (price === null) {
    const selectors = [
      '[itemprop="price"]',
      '[data-product-price]',
      '[class*="sale-price"]',
      '[class*="current-price"]',
      '[class*="product-price"]',
      '[class*="price"]',
    ];

    for (const selector of selectors) {
      if (price !== null) {
        break;
      }
      $(selector).each((_, element) => {
        if (price !== null) {
          return false;
        }
        const node = $(element);
        if (node.closest("del, s, [class*='old'], [class*='compare'], [class*='regular']").length > 0) {
          return;
        }
        const raw = node.attr("content") ?? node.attr("data-price") ?? node.text();
        const parsed = parsePriceText(raw);
        if (parsed !== null) {
          price = parsed;
        }
        return;
      });
    }
  }

  const compareRaw =
    $('del, s, [class*="old-price"], [class*="compare-price"], [class*="regular-price"]')
      .first()
      .text();
  if (compareRaw) {
    const parsed = parsePriceText(compareRaw);
    if (parsed !== null && price !== null && parsed > price) {
      compareAtPrice = parsed;
    }
  }

  let availability = parseAvailabilityValue(metaAvailability);
  if (!availability) {
    const stockText = [
      $('[itemprop="availability"]').attr("href"),
      $('[itemprop="availability"]').attr("content"),
      $('[class*="stock"], [class*="availability"]').first().text(),
    ]
      .filter(Boolean)
      .join(" ");
    availability = parseAvailabilityValue(stockText);
  }

  return {
    price,
    compareAtPrice,
    currency: metaCurrency ? metaCurrency.toUpperCase() : null,
    availability,
  };
}

function domBrand($: CheerioAPI): string | null {
  return (
    cleanText(
      $('[itemprop="brand"] [itemprop="name"]').first().text() ||
        $('[itemprop="brand"]').attr("content") ||
        $('[itemprop="brand"]').first().text() ||
        $(".product-brand, .brand, [class*='product__brand']").first().text(),
    ) || null
  );
}

function domSku($: CheerioAPI): string | null {
  const raw =
    $('[itemprop="sku"]').attr("content") ||
    $('[itemprop="sku"]').first().text() ||
    $(".sku, [class*='product-sku'], [class*='product__sku']").first().text();
  const clean = cleanText(raw);
  return clean ? clean.slice(0, 120) : null;
}

function domName($: CheerioAPI): string {
  const heading = cleanText(
    $('h1[itemprop="name"], h1[class*="product"], h1').first().text(),
  );
  if (heading) {
    return heading.slice(0, 240);
  }
  const og = metaContent($, "og:title");
  if (og) {
    return og.slice(0, 240);
  }
  return extractDocumentTitle($);
}

function samePageUrl(a: string, b: string): boolean {
  try {
    const left = new URL(a);
    const right = new URL(b);
    left.hash = "";
    right.hash = "";
    return left.toString().replace(/\/$/, "") === right.toString().replace(/\/$/, "");
  } catch {
    return a === b;
  }
}

const PRICE_IN_TEXT =
  /(?:৳|\$|€|£|₹|Tk\.?|BDT|USD|EUR|GBP|INR|BDT|taka)?\s*\d[\d.,]*\s*(?:৳|\$|€|£|₹|Tk\.?|BDT|USD|EUR|GBP|INR|taka)?/i;

function priceFromText(text: string): { price: number; currency: string | null } | null {
  const match = PRICE_IN_TEXT.exec(text);
  if (!match || !match[0]) {
    return null;
  }
  const price = parsePriceText(match[0]);
  if (price === null) {
    return null;
  }
  const upper = match[0].toUpperCase();
  let currency: string | null = null;
  if (/৳|TK|BDT|TAKA/.test(upper)) {
    currency = "BDT";
  } else if (/₹|INR/.test(upper)) {
    currency = "INR";
  } else if (/£|GBP/.test(upper)) {
    currency = "GBP";
  } else if (/€|EUR/.test(upper)) {
    currency = "EUR";
  } else if (/USD/.test(upper)) {
    currency = "USD";
  }
  return { price, currency };
}

export function extractProduct(
  html: string,
  pageUrl: string,
  options: ProductExtractOptions,
): ExtractedProduct | null {
  const $ = loadHtml(html);
  const nodes = extractJsonLdNodes($);
  const productNodes = findJsonLdNodes(nodes, "Product");
  const groupNodes = findJsonLdNodes(nodes, "ProductGroup");
  const product =
    productNodes.find((node) => Boolean(jsonLdString(node, "name"))) ??
    groupNodes.find((node) => Boolean(jsonLdString(node, "name"))) ??
    null;

  const domProduct = domPrice($);
  const jsonPrice = product ? priceInfoFromNode(product) : null;

  // JS storefronts (Next/Nuxt/SvelteKit) often ship the whole catalogue in
  // embedded JSON state while the visible DOM is a shell with no h1/price.
  const embeddedCandidates = embeddedProductCandidates($, pageUrl, 50);
  const embeddedExact =
    embeddedCandidates.find(
      (candidate) => candidate.url && samePageUrl(candidate.url, pageUrl),
    ) ?? null;
  const embeddedMatch =
    embeddedExact ??
    embeddedCandidates.find(
      (candidate) => candidate.price !== null && candidate.imageUrl,
    ) ??
    embeddedCandidates.find(
      (candidate) => candidate.price !== null || candidate.imageUrl,
    ) ??
    embeddedCandidates[0] ??
    null;

  let name = cleanText(
    product ? jsonLdString(product, "name") ?? "" : "",
  ) || domName($);
  if (!product && embeddedExact?.name) {
    // The embedded record for this exact URL beats a generic document title.
    name = embeddedExact.name;
  } else if (name.length < 2 && embeddedMatch?.name) {
    name = embeddedMatch.name;
  }

  if (name.length < 2) {
    return null;
  }

  const descriptionRaw =
    (product
      ? jsonLdString(product, "description") ??
        (isJsonObject(product["description"])
          ? jsonLdString(product["description"], "value")
          : null)
      : null) ??
    extractDocumentDescription($) ??
    findLongestParagraph($);

  const description = descriptionRaw
    ? htmlToPlainText(descriptionRaw).slice(0, 4000)
    : null;

  const priceInfo: PriceInfo = {
    price:
      jsonPrice?.price ??
      domProduct.price ??
      (embeddedExact?.price ?? embeddedMatch?.price ?? null),
    compareAtPrice:
      jsonPrice?.compareAtPrice ?? domProduct.compareAtPrice,
    currency:
      jsonPrice?.currency ??
      domProduct.currency ??
      embeddedExact?.currency ??
      embeddedMatch?.currency ??
      null,
    availability: jsonPrice?.availability ?? domProduct.availability,
  };

  const brand =
    (product ? jsonLdString(product, "brand") : null) ??
    (product && isJsonObject(product["brand"])
      ? jsonLdString(product["brand"], "name")
      : null) ??
    domBrand($);

  const sku =
    (product ? jsonLdString(product, "sku") ?? jsonLdString(product, "mpn") : null) ??
    domSku($);

  const externalId =
    (product
      ? jsonLdString(product, "productID") ??
        jsonLdString(product, "sku") ??
        jsonLdString(product, "mpn")
      : null) ?? null;

  const images: ImportedImage[] = [];
  const imageSeen = new Set<string>();
  const addImage = (image: ImportedImage): void => {
    if (images.length >= MAX_IMAGES) {
      return;
    }
    const url = upgradeSizedImageUrl(image.url);
    if (imageSeen.has(url)) {
      return;
    }
    imageSeen.add(url);
    images.push({ url, alt: image.alt });
  };

  for (const image of collectImageUrlsFromJsonLd(nodes, pageUrl, MAX_IMAGES)) {
    addImage(image);
  }
  for (const image of collectDomImageUrls($, pageUrl, MAX_IMAGES)) {
    addImage(image);
  }
  // Embedded-JSON image for this product, then the imgdownloader-style
  // full-page harvest (lazy data-*, srcset, <source>, background CSS,
  // gallery links) so no product image is missed on JS-rendered pages.
  const embeddedImage = embeddedExact?.imageUrl ?? embeddedMatch?.imageUrl ?? null;
  if (embeddedImage) {
    addImage({ url: embeddedImage, alt: name });
  }
  for (const image of collectAllPageImages($, pageUrl, MAX_IMAGES)) {
    addImage(image);
  }

  const breadcrumbs = extractBreadcrumbNames($, nodes);
  const productNameKey = name.toLowerCase();
  const categoryBreadcrumbs = breadcrumbs.filter(
    (entry) =>
      entry.toLowerCase() !== productNameKey &&
      !/^products?$|^shop$|^store$|^catalog(?:ue)?$|^all$/i.test(entry) &&
      (!brand || entry.toLowerCase() !== brand.toLowerCase()),
  );

  let categoryPath = product ? categoryValues(product) : [];
  if (categoryPath.length === 0) {
    categoryPath = categoryBreadcrumbs;
  }
  categoryPath = categoryPath
    .map((entry) => cleanText(entry))
    .filter((entry) => entry.length >= 2)
    .slice(-5);

  const attributes: ImportedAttribute[] = [];
  if (product) {
    mergeAttributes(attributes, attributeNodes(product));
  }
  const domAttributes = domAttributeValues($);
  mergeAttributes(attributes, domAttributes.attributes);

  let variations: ImportedVariation[] = product
    ? variationsFromJsonLd(product, pageUrl)
    : [];

  if (variations.length === 0 && domAttributes.variationHints.length > 0) {
    const labels = domAttributes.variationHints
      .map((hint) => hint.values.join(" / "))
      .join(" · ");
    if (labels.trim()) {
      variations = [
        {
          id: null,
          name: labels.slice(0, 160),
          sku: null,
          price: priceInfo.price,
          compare_at_price: priceInfo.compareAtPrice,
          availability: priceInfo.availability,
          attributes: Object.fromEntries(
            domAttributes.variationHints.map((hint) => [
              hint.name,
              hint.values.join(", "),
            ]),
          ),
          image_url: images[0]?.url ?? null,
        },
      ];
    }
  }

  const keywordsRaw = product ? product["keywords"] : null;
  const keywordValues: string[] = [];
  if (typeof keywordsRaw === "string") {
    keywordValues.push(
      ...keywordsRaw.split(",").map((entry) => cleanText(entry)),
    );
  } else if (Array.isArray(keywordsRaw)) {
    for (const entry of keywordsRaw) {
      if (typeof entry === "string") {
        keywordValues.push(cleanText(entry));
      }
    }
  }

  const tags = normaliseTags([
    ...keywordValues,
    ...extractMetaKeywords($),
    ...categoryBreadcrumbs.slice(-3),
    brand,
  ]);

  const finalPrice = priceInfo.price ?? 0;
  const currency = (
    priceInfo.currency ??
    options.defaultCurrency ??
    "BDT"
  ).toUpperCase();

  return {
    sourceUrl: pageUrl,
    externalId,
    primaryCategoryExternalId: null,
    name: name.slice(0, 240),
    description,
    brand: brand ? brand.slice(0, 120) : null,
    sku: sku ? sku.slice(0, 160) : null,
    price: Math.round(finalPrice * 100) / 100,
    compareAtPrice:
      priceInfo.compareAtPrice && priceInfo.compareAtPrice > finalPrice
        ? Math.round(priceInfo.compareAtPrice * 100) / 100
        : null,
    currency,
    availability: priceInfo.availability,
    tags,
    collections: normaliseTags(categoryBreadcrumbs),
    categoryPath,
    images,
    attributes,
    variations,
    sourceHash: hashSource([
      name,
      description,
      brand,
      sku,
      finalPrice,
      priceInfo.compareAtPrice,
      currency,
      priceInfo.availability,
      images.map((image) => image.url).join(","),
      JSON.stringify(variations),
    ]),
  };
}

const GENERIC_ANCHOR_TEXT =
  /^(?:home|home page|shop all|view all|see all|all products|products|next|previous|prev|back|cart|checkout|account|login|register|wishlist|compare|search|menu|more|learn more|read more|shop now|buy now|add to cart|contact|about|blog|faq|help|track order|returns|shipping|privacy|terms)$/i;

const PRICE_ONLY_TEXT =
  /^(?:৳|\$|€|£|₹|tk\.?|bdt|usd|eur|gbp|inr)?\s*[\d.,]+\s*(?:৳|\$|€|£|₹|tk\.?|bdt|usd|eur|gbp|inr|taka)?$/i;

function anchorName($: CheerioAPI, element: AnyNode): string {
  const node = $(element);
  return cleanText(
    node.text() ||
      node.attr("aria-label") ||
      node.attr("title") ||
      node.find("img").first().attr("alt") ||
      "",
  );
}

function isUsableCardName(text: string): boolean {
  const clean = cleanText(text);
  return (
    clean.length >= 2 &&
    clean.length <= 200 &&
    !GENERIC_ANCHOR_TEXT.test(clean) &&
    !PRICE_ONLY_TEXT.test(clean)
  );
}

function imageFromNode(
  node: Cheerio<AnyNode>,
  baseUrl: string,
): string | null {
  const candidates = [
    node.attr("data-zoom-image"),
    node.attr("data-large_image"),
    node.attr("data-large-image"),
    node.attr("data-original"),
    node.attr("data-lazy-src"),
    node.attr("data-lazy"),
    node.attr("data-src"),
    node.attr("data-srcset") ? parseSrcset(node.attr("data-srcset") ?? "") : null,
    node.attr("srcset") ? parseSrcset(node.attr("srcset") ?? "") : null,
    node.attr("content"),
    node.attr("src"),
  ];
  for (const candidate of candidates) {
    if (candidate) {
      const resolved = resolveHttpUrl(candidate, baseUrl);
      if (resolved) {
        return upgradeSizedImageUrl(resolved);
      }
    }
  }
  return null;
}

function cardNameFromContainer(
  container: Cheerio<AnyNode>,
): string | null {
  const heading = container.find("h1, h2, h3, h4").first().text();
  if (isUsableCardName(heading)) {
    return cleanText(heading).slice(0, 200);
  }
  const titled = container
    .find('[class*="title"], [class*="name"]')
    .first()
    .text();
  if (isUsableCardName(titled)) {
    return cleanText(titled).slice(0, 200);
  }
  return null;
}

function cardPriceFromContainer(
  container: Cheerio<AnyNode>,
  $: CheerioAPI,
): { price: number | null; currency: string | null } {
  const holder: {
    value: { price: number; currency: string | null } | null;
  } = { value: null };
  container
    .find('[class*="price"], [itemprop="price"], ins')
    .each((_, element) => {
      if (holder.value) {
        return false;
      }
      const parsed = priceFromText(cleanText($(element).text()));
      if (parsed) {
        holder.value = parsed;
      }
      return;
    });
  if (holder.value) {
    return { price: holder.value.price, currency: holder.value.currency };
  }
  const text = cleanText(container.text());
  const match = PRICE_IN_TEXT.exec(text);
  if (match && match[0] && /(?:৳|\$|€|£|₹|tk|bdt|usd|eur|gbp|inr|taka)/i.test(match[0])) {
    const parsed = priceFromText(match[0]);
    if (parsed) {
      return { price: parsed.price, currency: parsed.currency };
    }
  }
  return { price: null, currency: null };
}

export function parseCataloguePage(
  html: string,
  pageUrl: string,
  sourceUrl: string,
): CataloguePageParse {
  const $ = loadHtml(html);
  const nodes = extractJsonLdNodes($);
  const categoryLinks: CatalogueCategoryLink[] = [];
  const productLinks: CatalogueProductLink[] = [];
  const nextPageUrls: string[] = [];
  const categorySeen = new Set<string>();
  const productSeen = new Set<string>();
  const nextSeen = new Set<string>();
  const cardByUrl = new Map<string, CatalogueProductCard>();

  const upsertCard = (card: CatalogueProductCard): void => {
    if (!card.url || cardByUrl.size >= 300 && !cardByUrl.has(card.url)) {
      return;
    }
    const existing = cardByUrl.get(card.url);
    if (!existing) {
      cardByUrl.set(card.url, card);
      return;
    }
    if (!existing.imageUrl && card.imageUrl) {
      existing.imageUrl = card.imageUrl;
    }
    if (existing.price === null && card.price !== null) {
      existing.price = card.price;
      existing.currency = card.currency;
    }
    if (card.name && card.name.length > existing.name.length) {
      existing.name = card.name;
    }
  };

  const resolvedPageUrl = new URL(pageUrl);
  const pageNumberOf = (url: URL): number | null => {
    const param =
      url.searchParams.get("page") ??
      url.searchParams.get("paged") ??
      url.searchParams.get("p");
    if (param) {
      const parsed = Number.parseInt(param, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
    const match = /\/(?:page|paged)\/(\d+)/i.exec(url.pathname);
    if (match) {
      const parsed = Number.parseInt(match[1] ?? "", 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
  };
  const currentPageNumber = pageNumberOf(resolvedPageUrl) ?? 1;
  const stripPagePath = (pathname: string): string =>
    pathname.replace(/\/(?:page|paged)\/\d+\/?$/i, "") || "/";

  const addNext = (raw: string | null | undefined): void => {
    if (!raw || nextPageUrls.length >= 10) {
      return;
    }
    const cleaned = cleanCrawlUrl(raw, sourceUrl);
    if (!cleaned || cleaned === pageUrl || nextSeen.has(cleaned)) {
      return;
    }
    nextSeen.add(cleaned);
    nextPageUrls.push(cleaned);
  };

  const relNext =
    $('link[rel="next"]').attr("href") ??
    $('a[rel="next"]').attr("href");
  if (relNext) {
    addNext(resolveHttpUrl(relNext, pageUrl));
  }

  // Embedded JSON state (Next __NEXT_DATA__, Nuxt payloads, JSON-LD) is
  // computed once: it feeds both cards here and the hydration fallback.
  const embeddedCandidates = embeddedProductCandidates($, pageUrl, 120);

  const addProductLink = (cleaned: string): void => {
    if (productSeen.size >= 700 || productSeen.has(cleaned)) {
      return;
    }
    productSeen.add(cleaned);
    productLinks.push({ url: cleaned });
  };

  const buildCard = (
    node: Cheerio<AnyNode>,
    cleaned: string,
    anchorText: string,
  ): CatalogueProductCard | null => {
    const container =
      node.closest(
        'li, article, [class*="product-card"], [class*="product__card"], [class*="product-item"], [class*="product-tile"], [class*="product"], [class*="card"], [class*="tile"], [class*="listing"]',
      ).length > 0
        ? node.closest(
            'li, article, [class*="product-card"], [class*="product__card"], [class*="product-item"], [class*="product-tile"], [class*="product"], [class*="card"], [class*="tile"], [class*="listing"]',
          )
        : node.parent();

    let name: string | null = null;
    if (isUsableCardName(anchorText)) {
      name = cleanText(anchorText).slice(0, 200);
    } else {
      name = cardNameFromContainer(container);
    }
    if (!name) {
      const alt =
        node.find("img").first().attr("alt") ??
        container.find("img").first().attr("alt") ??
        node.attr("title") ??
        node.attr("aria-label") ??
        "";
      if (isUsableCardName(alt)) {
        name = cleanText(alt).slice(0, 200);
      }
    }
    if (!name) {
      return null;
    }

    let imageUrl =
      imageFromNode(node.find("img").first(), pageUrl) ??
      imageFromNode(container.find("img").first(), pageUrl);
    if (!imageUrl) {
      const backgroundRe = /url\(\s*['"]?([^'")]+)['"]?\s*\)/i;
      container.find("[style]").each((_, styled) => {
        if (imageUrl) {
          return false;
        }
        const match = backgroundRe.exec($(styled).attr("style") ?? "");
        if (match?.[1]) {
          imageUrl = resolveHttpUrl(match[1], pageUrl);
        }
        return;
      });
    }

    const { price, currency } = cardPriceFromContainer(container, $);
    return { url: cleaned, name, imageUrl, price, currency };
  };

  $("a[href]").each((_, element) => {
    if (productLinks.length > 700 && categoryLinks.length > 300) {
      return false;
    }
    const node = $(element);
    const href = node.attr("href");
    if (!href) {
      return;
    }
    const cleaned = cleanCrawlUrl(resolveHttpUrl(href, pageUrl) ?? "", sourceUrl);
    if (!cleaned || cleaned === pageUrl) {
      return;
    }
    const url = new URL(cleaned);
    if (isUtilityPath(url.pathname)) {
      return;
    }

    const text = anchorName($, element);
    const context = anchorContext(node);
    const likelyProduct = isLikelyProductUrl(cleaned);
    const likelyCategory = isLikelyCategoryUrl(cleaned);
    const segments = url.pathname.split("/").filter(Boolean);
    const inMain =
      node.closest('main, article, [role="main"]').length > 0;
    const inChrome =
      node.closest("header, footer, nav").length > 0 && !inMain;
    const cardClass = /(?:product|card|item|listing|tile|goods)/i.test(
      context.className,
    );
    const hasProductData =
      node.closest("[data-product-id], [data-product], [data-handle]").length >
      0;
    const hasImage = node.find("img").length > 0;
    const inHeading =
      node.closest("h1, h2, h3, h4").length > 0;

    let score = 0;
    if (likelyProduct) score += 50;
    if (likelyCategory) score -= 30;
    if (hasProductData) score += 40;
    if (cardClass) score += 25;
    if (hasImage) score += 15;
    if (context.hasPrice) score += 20;
    if (inMain) score += 10;
    if (inHeading) score += 10;
    if (segments.length >= 3) score += 8;
    else if (segments.length === 2) score += 4;
    if (inChrome) score -= 5;
    if (GENERIC_ANCHOR_TEXT.test(text) || PRICE_ONLY_TEXT.test(text)) {
      score -= 30;
    }

    const isProduct =
      score >= 40 ||
      (hasProductData && !likelyCategory) ||
      (likelyProduct && !likelyCategory);

    if (isProduct) {
      addProductLink(cleaned);
      const card = buildCard(node, cleaned, text);
      if (card) {
        upsertCard(card);
      }
      if (!likelyCategory) {
        return;
      }
    }

    if (!text || text.length < 2 || text.length > 100) {
      return;
    }
    // Custom shops often use bare slugs for categories (/shoes, /sale).
    // Menu/nav links with short labels and no product signals qualify.
    const inMenu =
      node.closest(
        'nav, header, footer, [class*="menu"], [class*="nav"], [role="navigation"]',
      ).length > 0;
    const categoryFallback =
      inMenu &&
      !isProduct &&
      !hasImage &&
      !cardClass &&
      segments.length >= 1 &&
      segments.length <= 3 &&
      !/\.(?:html?|php|aspx?|xml|json)$/i.test(url.pathname);
    if (!likelyCategory && !categoryFallback) {
      return;
    }
    if (GENERIC_ANCHOR_TEXT.test(text)) {
      return;
    }

    if (categorySeen.size >= 300) {
      return;
    }

    const path = categoryPathFromUrl(cleaned, text);
    if (path.length === 0) {
      return;
    }

    const key = path.join(" / ").toLowerCase();
    if (categorySeen.has(key)) {
      return;
    }
    categorySeen.add(key);
    categoryLinks.push({
      url: cleaned,
      name: text.slice(0, 80),
      path,
    });
    return;
  });

  // Products that only exist in embedded JSON state (JS shells with no
  // server-rendered anchors): same-site product-shaped records qualify
  // even with slug-only URLs.
  for (const candidate of embeddedCandidates) {
    if (!candidate.url || !candidate.name) {
      continue;
    }
    const cleaned = cleanCrawlUrl(candidate.url, sourceUrl);
    if (!cleaned || cleaned === pageUrl) {
      continue;
    }
    const candidateUrl = new URL(cleaned);
    if (
      isUtilityPath(candidateUrl.pathname) ||
      isLikelyCategoryUrl(cleaned)
    ) {
      continue;
    }
    addProductLink(cleaned);
    upsertCard({
      url: cleaned,
      name: candidate.name.slice(0, 200),
      imageUrl: candidate.imageUrl
        ? upgradeSizedImageUrl(candidate.imageUrl)
        : null,
      price: candidate.price,
      currency: candidate.currency,
    });
  }

  // RSC/flight payloads and inline state: quoted URL strings that were
  // never rendered as anchors. Strict product-shape filtering keeps
  // asset/API routes out.
  if (productLinks.length < 700) {
    for (const raw of extractQuotedPathStrings(html, pageUrl, 400)) {
      const cleaned = cleanCrawlUrl(raw, sourceUrl);
      if (!cleaned || cleaned === pageUrl) {
        continue;
      }
      const quotedUrl = new URL(cleaned);
      const firstSegment = (
        quotedUrl.pathname.split("/").filter(Boolean)[0] ?? ""
      ).toLowerCase();
      if (
        ["_next", "_nuxt", "api", "static", "assets", "_vercel", "cdn-cgi"].includes(
          firstSegment,
        ) ||
        isUtilityPath(quotedUrl.pathname) ||
        /\.(?:js|css|json|xml|png|jpe?g|webp|svg|ico|woff2?|txt|map)(?:\?|$)/i.test(
          quotedUrl.pathname,
        )
      ) {
        continue;
      }
      if (isLikelyProductUrl(cleaned)) {
        addProductLink(cleaned);
      } else if (
        categoryLinks.length === 0 &&
        isLikelyCategoryUrl(cleaned) &&
        !productSeen.has(cleaned)
      ) {
        const path = categoryPathFromUrl(cleaned, "");
        if (path.length > 0) {
          const key = path.join(" / ").toLowerCase();
          if (!categorySeen.has(key)) {
            categorySeen.add(key);
            categoryLinks.push({
              url: cleaned,
              name: path[path.length - 1] ?? path[0] ?? "Category",
              path,
            });
          }
        }
      }
    }
  }

  $(
    'a[href*="page="], a[href*="/page/"], a[href*="paged="], a[rel="next"]',
  ).each((_, element) => {
    if (nextPageUrls.length >= 10) {
      return false;
    }
    const node = $(element);
    const raw = node.attr("href");
    if (!raw) {
      return;
    }
    const cleaned = cleanCrawlUrl(resolveHttpUrl(raw, pageUrl) ?? "", sourceUrl);
    if (!cleaned || cleaned === pageUrl) {
      return;
    }
    const url = new URL(cleaned);
    if (isUtilityPath(url.pathname)) {
      return;
    }
    const candidateNumber = pageNumberOf(url);
    const sameBase =
      stripPagePath(url.pathname) === stripPagePath(resolvedPageUrl.pathname);
    if (
      sameBase &&
      candidateNumber !== null &&
      candidateNumber > currentPageNumber
    ) {
      addNext(cleaned);
      return;
    }
    const label = cleanText(node.text());
    if (/^(?:next|›|»|→|>)$/i.test(label) && sameBase) {
      addNext(cleaned);
    }
    return;
  });

  return {
    title: extractDocumentTitle($),
    description: extractDocumentDescription($),
    imageUrl: metaContent($, "og:image", "twitter:image"),
    breadcrumbNames: extractBreadcrumbNames($, nodes),
    hasProductStructuredData:
      findJsonLdNodes(nodes, "Product").length > 0 ||
      findJsonLdNodes(nodes, "ProductGroup").length > 0 ||
      embeddedCandidates.length > 0 ||
      metaContent($, "og:type")?.toLowerCase() === "product",
    categoryLinks,
    productLinks,
    nextPageUrls,
    productCards: [...cardByUrl.values()],
  };
}
export function parseSitemapXml(
  xml: string,
  sitemapUrl: string,
): SitemapContent {
  const $ = load(xml, { xmlMode: true });
  const sitemapUrls: string[] = [];
  const pageUrls: string[] = [];
  const sitemapSeen = new Set<string>();
  const pageSeen = new Set<string>();

  const add = (target: string[], seen: Set<string>, raw: string): void => {
    const resolved = resolveHttpUrl(raw, sitemapUrl);
    if (!resolved || seen.has(resolved)) {
      return;
    }
    seen.add(resolved);
    target.push(resolved);
  };

  $("sitemap > loc, sitemapindex > sitemap > loc").each((_, element) => {
    add(sitemapUrls, sitemapSeen, $(element).text());
  });

  $("url > loc, urlset > url > loc").each((_, element) => {
    add(pageUrls, pageSeen, $(element).text());
  });

  if (sitemapUrls.length === 0 && pageUrls.length === 0) {
    // Broken XML but usable <loc> tags still help some stores.
    for (const match of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)) {
      const raw = match[1]
        .replaceAll("&amp;", "&")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">");
      if (/\.xml(?:$|\?)/i.test(raw)) {
        add(sitemapUrls, sitemapSeen, raw);
      } else {
        add(pageUrls, pageSeen, raw);
      }
    }
  }

  return { sitemapUrls, pageUrls };
}
