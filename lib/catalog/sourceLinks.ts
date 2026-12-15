import {
  DELIVERYHOBE_API_ORIGIN,
  DELIVERYHOBE_ORIGIN,
  isDeliveryHobeUrl,
} from "@/lib/website-import/deliveryhobe";
import { parseGenericApiProducts } from "@/lib/website-import/platform";

/**
 * DeliveryHobe product-link support for the Import Studio.
 *
 * The admin uploads ONE ZIP of photos (any file names) plus a links file:
 * one DeliveryHobe product link per line, or a CSV with a `link` column and
 * an optional `image` column that names the ZIP photo for that link.
 * Snapshots (name, price, description, tags, category, photos) are fetched
 * from DeliveryHobe's public API so each ZIP photo can be matched and its
 * draft filled in automatically.
 */

export const MAX_SOURCE_LINKS = 500;
export const MAX_LINKS_FILE_BYTES = 2 * 1024 * 1024;
export const SOURCE_LINK_FETCH_CONCURRENCY = 8;
const FETCH_TIMEOUT_MS = 8_000;

export type SourceLinkEntry = {
  productId: string;
  sourceUrl: string;
  /** ZIP file name explicitly mapped to this link (CSV `image` column). */
  imageName: string | null;
  /** Optional price override (CSV `price` column). */
  priceOverride: number | null;
};

export type SourceProductSnapshot = {
  externalId: string;
  sourceUrl: string;
  name: string;
  price: number;
  compareAtPrice: number | null;
  currency: string;
  description: string | null;
  tags: string[];
  categoryPath: string | null;
  images: string[];
  available: boolean;
};

export type SourceLinksParseResult = {
  entries: SourceLinkEntry[];
  invalid: string[];
};

const PRODUCT_PATH_PATTERN = /^\/product\/(\d{1,12})\/?$/i;
const NUMERIC_ID_PATTERN = /^\d{1,12}$/;

/** Numeric DeliveryHobe product id from a link, path, or bare id. */
export function extractDeliveryHobeProductId(input: string): string | null {
  const trimmed = input.trim().replace(/^["']|["']$/g, "");
  if (!trimmed) {
    return null;
  }

  if (NUMERIC_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }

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
    const match = url.pathname.match(PRODUCT_PATH_PATTERN);
    return match?.[1] ?? null;
  }

  if (trimmed.startsWith("/")) {
    const match = trimmed.match(PRODUCT_PATH_PATTERN);
    return match?.[1] ?? null;
  }

  return null;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  fields.push(current.trim());
  return fields;
}

function looksLikeImageName(value: string): boolean {
  return /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(value.trim());
}

function parsePrice(value: string): number | null {
  const cleaned = value.replace(/[^\d.]/g, "");
  if (!cleaned) {
    return null;
  }
  const price = Number(cleaned);
  return Number.isFinite(price) && price >= 0 && price < 10_000_000
    ? Math.round(price * 100) / 100
    : null;
}

/**
 * Parse the links file. Accepts plain text (one link per line, multiple
 * per line allowed) or CSV with a header row (`link`, optional `image`,
 * `price`) or header-less `link,image` / `link,price` pairs.
 */
export function parseSourceLinksFile(text: string): SourceLinksParseResult {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));

  const entries: SourceLinkEntry[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  const push = (entry: SourceLinkEntry): void => {
    if (seen.has(entry.productId)) {
      return;
    }
    seen.add(entry.productId);
    entries.push(entry);
  };

  if (lines.length === 0) {
    return { entries, invalid };
  }

  const firstFields = parseCsvLine(lines[0]).map((field) =>
    field.toLowerCase(),
  );
  const hasHeader =
    firstFields.length > 1 &&
    firstFields.some((field) =>
      ["link", "url", "product", "product_link", "source"].includes(field),
    );

  const columnIndex = (names: string[]): number =>
    firstFields.findIndex((field) => names.includes(field));

  const bodyStart = hasHeader ? 1 : 0;
  const linkColumn = hasHeader ? columnIndex(["link", "url", "product", "product_link", "source"]) : 0;
  const imageColumn = hasHeader
    ? columnIndex(["image", "file", "filename", "photo", "image_name"])
    : -1;
  const priceColumn = hasHeader ? columnIndex(["price", "selling_price"]) : -1;

  for (let index = bodyStart; index < lines.length; index += 1) {
    const line = lines[index];
    const fields = line.includes(",")
      ? parseCsvLine(line)
      : line.split(/\s+/).filter(Boolean);

    const rawLink = fields[linkColumn >= 0 ? linkColumn : 0] ?? "";
    const productId = extractDeliveryHobeProductId(rawLink);
    if (!productId) {
      invalid.push(line.slice(0, 200));
      continue;
    }

    let imageName: string | null = null;
    let priceOverride: number | null = null;

    if (imageColumn >= 0 && fields[imageColumn]) {
      imageName = fields[imageColumn].trim();
    } else if (
      !hasHeader &&
      fields.length > 1 &&
      looksLikeImageName(fields[1] ?? "")
    ) {
      imageName = (fields[1] ?? "").trim();
    }

    if (priceColumn >= 0 && fields[priceColumn]) {
      priceOverride = parsePrice(fields[priceColumn]);
    } else if (!hasHeader && fields.length > 1 && !imageName) {
      priceOverride = parsePrice(fields[1] ?? "");
    }

    push({
      productId,
      sourceUrl: `${DELIVERYHOBE_ORIGIN}/product/${productId}`,
      imageName,
      priceOverride,
    });
  }

  return { entries, invalid };
}

async function fetchProductSnapshot(
  productId: string,
): Promise<SourceProductSnapshot | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${DELIVERYHOBE_API_ORIGIN}/v2/web/products/${productId}`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "ZingoDelivery-ImportStudio/1.0",
        },
        signal: controller.signal,
        cache: "no-store",
      },
    );
    if (!response.ok) {
      return null;
    }
    const data: unknown = await response.json();
    if (!data || typeof data !== "object" || !("payload" in data)) {
      return null;
    }
    const payload = (data as { payload: unknown }).payload;
    if (!payload || typeof payload !== "object") {
      return null;
    }
    const parsed = parseGenericApiProducts(
      { payload: [payload] },
      {
        apiBaseUrl: DELIVERYHOBE_API_ORIGIN,
        sourceOrigin: DELIVERYHOBE_ORIGIN,
        style: "v2",
        defaultCurrency: "BDT",
      },
    );
    const product = parsed[0];
    if (!product || product.name.trim().length < 2) {
      return null;
    }
    return {
      externalId: productId,
      sourceUrl: `${DELIVERYHOBE_ORIGIN}/product/${productId}`,
      name: product.name.slice(0, 240),
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      currency: product.currency || "BDT",
      description: product.description,
      tags: product.tags,
      categoryPath:
        product.categoryPath.length > 0
          ? product.categoryPath.join(" / ").slice(0, 500)
          : null,
      images: product.images.map((image) => image.url).slice(0, 8),
      available: product.availability !== "out_of_stock",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Fetch every link's live product data, with bounded concurrency. */
export async function fetchSourceProductSnapshots(
  entries: SourceLinkEntry[],
  budgetMs = 40_000,
): Promise<{
  snapshots: SourceProductSnapshot[];
  unresolvedIds: string[];
}> {
  const snapshots: SourceProductSnapshot[] = [];
  const unresolvedIds: string[] = [];
  const queue = [...entries];
  const startedAt = Date.now();

  const worker = async (): Promise<void> => {
    for (;;) {
      const next = queue.shift();
      if (!next) {
        return;
      }
      if (Date.now() - startedAt > budgetMs) {
        unresolvedIds.push(next.productId);
        continue;
      }
      const snapshot = await fetchProductSnapshot(next.productId);
      if (snapshot) {
        snapshots.push(snapshot);
      } else {
        unresolvedIds.push(next.productId);
      }
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(SOURCE_LINK_FETCH_CONCURRENCY, queue.length) },
      () => worker(),
    ),
  );

  return { snapshots, unresolvedIds };
}

function normaliseForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type SourceMatchCandidate = {
  externalId: string;
  name: string;
  imageHashes: Array<{ sha256: string; url: string }>;
};

export type SourceMatch = {
  externalId: string;
  kind: "filename" | "folder" | "hash" | "name";
  score: number;
};

/**
 * Match one ZIP image to a source product using, in priority order:
 *   filename product id, folder product id, exact image fingerprint, and
 *   finally the product name appearing in the photo's path.
 */
export function matchSourceProduct(
  entry: { filePath: string; fileName: string; sha256: string },
  candidates: SourceMatchCandidate[],
): SourceMatch | null {
  if (candidates.length === 0) {
    return null;
  }

  const byId = new Map(candidates.map((candidate) => [candidate.externalId, candidate]));

  // 1) Original DeliveryHobe download names start with the product id
  //    (10359_broad-spinner-jet-lighter.jpg).
  const fileMatch = entry.fileName.match(/(?:^|[^0-9])(\d{3,12})(?:[^0-9]|$)/);
  if (fileMatch && byId.has(fileMatch[1])) {
    return { externalId: fileMatch[1], kind: "filename", score: 95 };
  }

  // 2) Folder names containing a product id (one folder per product).
  const folderTokens = entry.filePath.split("/").slice(0, -1);
  for (const folder of folderTokens) {
    const match = folder.match(/(?:^|[^0-9])(\d{3,12})(?:[^0-9]|$)/);
    if (match && byId.has(match[1])) {
      return { externalId: match[1], kind: "folder", score: 90 };
    }
  }

  // 3) Exact image fingerprint: byte-identical copies of a source photo.
  for (const candidate of candidates) {
    if (
      candidate.imageHashes.some((hash) => hash.sha256 === entry.sha256)
    ) {
      return { externalId: candidate.externalId, kind: "hash", score: 100 };
    }
  }

  // 4) Product name contained in the path (e.g. "Broad Spinner Jet
  //    Lighter/photo 1.jpg"). Only when the name is distinctive and
  //    unambiguous.
  const path = normaliseForMatch(entry.filePath);
  const nameMatches = candidates.filter((candidate) => {
    const name = normaliseForMatch(candidate.name);
    return name.length >= 6 && path.includes(name);
  });
  if (nameMatches.length === 1) {
    return { externalId: nameMatches[0].externalId, kind: "name", score: 70 };
  }

  return null;
}
