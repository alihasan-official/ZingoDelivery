import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";

import {
  cacheArchive,
  clearCachedArchive,
  readCachedArchive,
} from "@/lib/catalog/archiveCache";
import {
  isCatalogAiConfigured,
  recognizeProductImage,
} from "@/lib/catalog/ai";
import { categorySkuPrefix } from "@/lib/catalog/categories";
import {
  matchSourceProduct,
  type SourceMatchCandidate,
} from "@/lib/catalog/sourceLinks";
import { extractZipImages, humanizeFileLabel } from "@/lib/catalog/zip";
import { isDeliveryHobeUrl } from "@/lib/website-import/deliveryhobe";
import type {
  CatalogImportBatchRow,
  CatalogImportBatchStatus,
  Database,
  Json,
} from "@/types/database";

const ARCHIVE_BUCKET = "catalog-imports";
const PRODUCT_IMAGE_BUCKET = "product-images";
const CLAIM_CHUNK_SIZE = 6;
const DEFAULT_TIME_BUDGET_MS = 22_000;
const MAX_AI_CALLS_PER_PASS = 3;

type TypedSupabase = SupabaseClient<Database>;

type ClaimedEntry = {
  id: string;
  batch_id: string;
  file_path: string;
  zip_entry_path: string;
  file_name: string;
  category_path: string;
  category_id: string | null;
  file_size: number;
  mime_type: string | null;
  attempts: number;
};

export type ImportProgress = {
  status: CatalogImportBatchStatus;
  totalEntries: number;
  processedImages: number;
  failedImages: number;
  duplicateImages: number;
  draftCount: number;
  skippedCount: number;
};

export type ImportPassResult = {
  progress: ImportProgress | null;
  error: string | null;
};

function isRecord(value: Json): value is { [key: string]: Json } {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: Json | undefined, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function numberValue(value: Json | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : fallback;
}

function batchStatus(value: Json | undefined): CatalogImportBatchStatus {
  switch (value) {
    case "mapping":
    case "queued":
    case "processing":
    case "review":
    case "completed":
    case "failed":
    case "cancelled":
      return value;
    default:
      return "processing";
  }
}

function parseClaimed(value: Json): ClaimedEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const entries: ClaimedEntry[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    const id = stringValue(item.id);
    const batchId = stringValue(item.batch_id);
    const filePath = stringValue(item.file_path);
    const zipEntryPath = stringValue(item.zip_entry_path);
    const fileName = stringValue(item.file_name);
    const categoryPath = stringValue(item.category_path);

    if (!id || !batchId || !filePath || !zipEntryPath || !fileName) {
      continue;
    }

    entries.push({
      id,
      batch_id: batchId,
      file_path: filePath,
      zip_entry_path: zipEntryPath,
      file_name: fileName,
      category_path: categoryPath,
      category_id:
        typeof item.category_id === "string" ? item.category_id : null,
      file_size: numberValue(item.file_size),
      mime_type: typeof item.mime_type === "string" ? item.mime_type : null,
      attempts: numberValue(item.attempts),
    });
  }

  return entries;
}

function parseProgress(value: Json): ImportProgress | null {
  if (!isRecord(value)) {
    return null;
  }
  return {
    status: batchStatus(value.status),
    totalEntries: numberValue(value.total_entries),
    processedImages: numberValue(value.processed_images),
    failedImages: numberValue(value.failed_images),
    duplicateImages: numberValue(value.duplicate_images),
    draftCount: numberValue(value.draft_count),
    skippedCount: numberValue(value.skipped_count),
  };
}

export async function getImportProgress(
  supabase: TypedSupabase,
  batchId: string,
): Promise<ImportProgress | null> {
  const { data, error } = await supabase.rpc(
    "refresh_catalog_import_batch",
    { p_batch_id: batchId },
  );
  if (error) {
    return null;
  }
  return parseProgress(data);
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message.slice(0, 1000);
  }
  return fallback;
}

async function markBatchFailed(
  supabase: TypedSupabase,
  batchId: string,
  message: string,
): Promise<void> {
  await supabase
    .from("catalog_import_batches")
    .update({
      status: "failed",
      error: message.slice(0, 1000),
    })
    .eq("id", batchId);
}

async function markEntryFailed(
  supabase: TypedSupabase,
  entryId: string,
  message: string,
): Promise<void> {
  await supabase.rpc("fail_catalog_import_entry", {
    p_entry_id: entryId,
    p_status: "failed",
    p_error: message.slice(0, 1000),
  });
}

type SourceProductRow = {
  id: string;
  external_id: string;
  name: string;
  images: string[];
  image_hashes: Array<{ sha256: string; url: string }> | null;
};

type SourceMatchContext = {
  /** entry id → matched source row id (explicit CSV mapping). */
  explicitByEntryId: Map<string, string>;
  /** external product id → source row. */
  rowByExternalId: Map<string, SourceProductRow>;
  candidates: SourceMatchCandidate[];
};

const SOURCE_HASH_CONCURRENCY = 6;
const SOURCE_HASH_IMAGES_PER_PRODUCT = 6;
const SOURCE_HASH_VARIANT_IMAGES = 3;
const SOURCE_HASH_MAX_VARIANTS = 12;
const SOURCE_HASH_MAX_IMAGE_BYTES = 12 * 1024 * 1024;

/**
 * DeliveryHobe serves the same photo at several renditions
 * (/image/thumb|mobile|full/...). Photos saved from a category page are
 * often thumbnails, so those renditions are indexed too — a thumbnail
 * download still matches byte-for-byte.
 */
function sourceImageVariantUrls(images: string[]): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const push = (url: string): void => {
    if (url && !seen.has(url) && urls.length < SOURCE_HASH_MAX_VARIANTS) {
      seen.add(url);
      urls.push(url);
    }
  };

  images.slice(0, SOURCE_HASH_IMAGES_PER_PRODUCT).forEach((url, index) => {
    push(url);
    if (index < SOURCE_HASH_VARIANT_IMAGES && url.includes("/image/full/")) {
      push(url.replace("/image/full/", "/image/thumb/"));
      push(url.replace("/image/full/", "/image/mobile/"));
    }
  });

  return urls;
}

function sourceImageUrls(value: Json): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const urls: string[] = [];
  for (const entry of value) {
    const url =
      typeof entry === "string"
        ? entry
        : isRecord(entry) && typeof entry["url"] === "string"
          ? entry["url"]
          : null;
    if (url && /^https?:\/\//i.test(url) && !urls.includes(url)) {
      urls.push(url);
    }
    if (urls.length >= 8) {
      break;
    }
  }
  return urls;
}

function sourceImageHashes(
  value: Json,
): Array<{ sha256: string; url: string }> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const hashes: Array<{ sha256: string; url: string }> = [];
  for (const entry of value) {
    if (
      isRecord(entry) &&
      typeof entry["sha256"] === "string" &&
      typeof entry["url"] === "string"
    ) {
      hashes.push({ sha256: entry["sha256"], url: entry["url"] });
    }
  }
  return hashes;
}

async function hashRemoteImage(
  url: string,
): Promise<{ sha256: string; url: string } | null> {
  // Only DeliveryHobe's own hosts are ever fetched while indexing.
  if (!isDeliveryHobeUrl(url)) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: { "User-Agent": "ZingoDelivery-ImportStudio/1.0" },
    });
    if (!response.ok) {
      return null;
    }
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength <= 0 || buffer.byteLength > SOURCE_HASH_MAX_IMAGE_BYTES) {
      return null;
    }
    return {
      sha256: createHash("sha256").update(buffer).digest("hex"),
      url,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Build the exact-fingerprint index for the batch's linked products so an
 * uploaded photo (even with a random name) can be recognised as a copy of a
 * source photo. Bounded by time; resumes on the next worker pass.
 */
async function indexSourceProductHashes(
  supabase: TypedSupabase,
  batchId: string,
  budgetMs: number,
): Promise<{ complete: boolean; indexed: number; total: number }> {
  const startedAt = Date.now();
  const queue: SourceProductRow[] = [];

  const { data: pending, error } = await supabase
    .from("catalog_import_source_products")
    .select("id, external_id, name, images, image_hashes")
    .eq("batch_id", batchId)
    .is("image_hashes", null)
    .order("id", { ascending: true })
    .limit(60);

  if (error) {
    return { complete: false, indexed: 0, total: 0 };
  }

  for (const row of pending ?? []) {
    queue.push({
      id: row.id,
      external_id: row.external_id,
      name: row.name,
      images: sourceImageUrls(row.images),
      image_hashes: null,
    });
  }

  const totalResult = await supabase
    .from("catalog_import_source_products")
    .select("id", { count: "exact", head: true })
    .eq("batch_id", batchId);
  const total = totalResult.count ?? queue.length;

  if (queue.length === 0) {
    return { complete: true, indexed: 0, total };
  }

  let indexed = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      if (Date.now() - startedAt > budgetMs) {
        return;
      }
      const next = queue.shift();
      if (!next) {
        return;
      }
      const urls = sourceImageVariantUrls(next.images);
      const hashes: Array<{ sha256: string; url: string }> = [];
      for (const url of urls) {
        if (Date.now() - startedAt > budgetMs) {
          break;
        }
        const hash = await hashRemoteImage(url);
        if (hash) {
          hashes.push(hash);
        }
      }
      // An empty list is stored on failure so the index never blocks the
      // batch forever; other match kinds still work for that product.
      const { error: updateError } = await supabase
        .from("catalog_import_source_products")
        .update({ image_hashes: hashes })
        .eq("id", next.id);
      if (!updateError) {
        indexed += 1;
      }
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(SOURCE_HASH_CONCURRENCY, queue.length) },
      () => worker(),
    ),
  );

  const remainingResult = await supabase
    .from("catalog_import_source_products")
    .select("id", { count: "exact", head: true })
    .eq("batch_id", batchId)
    .is("image_hashes", null);

  return {
    complete: (remainingResult.count ?? 0) === 0,
    indexed,
    total,
  };
}

async function loadSourceMatchContext(
  supabase: TypedSupabase,
  batchId: string,
): Promise<SourceMatchContext> {
  const empty: SourceMatchContext = {
    explicitByEntryId: new Map(),
    rowByExternalId: new Map(),
    candidates: [],
  };

  const { data: rows, error } = await supabase
    .from("catalog_import_source_products")
    .select("id, external_id, name, images, image_hashes")
    .eq("batch_id", batchId);

  if (error || !rows || rows.length === 0) {
    return empty;
  }

  const rowByExternalId = new Map<string, SourceProductRow>();
  const candidates: SourceMatchCandidate[] = [];
  for (const row of rows) {
    const parsed: SourceProductRow = {
      id: row.id,
      external_id: row.external_id,
      name: row.name,
      images: sourceImageUrls(row.images),
      image_hashes: sourceImageHashes(row.image_hashes),
    };
    rowByExternalId.set(parsed.external_id, parsed);
    candidates.push({
      externalId: parsed.external_id,
      name: parsed.name,
      imageHashes: parsed.image_hashes ?? [],
    });
  }

  const explicitByEntryId = new Map<string, string>();
  const { data: entries } = await supabase
    .from("catalog_import_entries")
    .select("id, source_product_id")
    .eq("batch_id", batchId)
    .not("source_product_id", "is", null)
    .limit(5000);
  for (const entry of entries ?? []) {
    if (entry.source_product_id) {
      explicitByEntryId.set(entry.id, entry.source_product_id);
    }
  }

  return { explicitByEntryId, rowByExternalId, candidates };
}

function normaliseTags(values: Array<string | null | undefined>): string[] {
  const tags: string[] = [];
  for (const value of values) {
    if (!value) {
      continue;
    }
    const tag = value.trim().toLowerCase().slice(0, 40);
    if (tag.length >= 2 && !tags.includes(tag)) {
      tags.push(tag);
    }
    if (tags.length >= 12) {
      break;
    }
  }
  return tags;
}

async function downloadArchive(
  supabase: TypedSupabase,
  batch: CatalogImportBatchRow,
): Promise<Uint8Array> {
  const cached = readCachedArchive(batch.id);
  if (cached) {
    return cached;
  }

  const { data, error } = await supabase.storage
    .from(ARCHIVE_BUCKET)
    .download(batch.archive_path);

  if (error || !data) {
    throw new Error(
      `The uploaded ZIP could not be downloaded: ${error?.message ?? "missing file"}`,
    );
  }

  const bytes = new Uint8Array(await data.arrayBuffer());
  cacheArchive(batch.id, bytes);
  return bytes;
}

/**
 * Process a bounded slice of an import batch. The client polls this endpoint
 * (also after a reload), and the DB claim RPC makes every pass idempotent and
 * safe against concurrent tabs. Drafts are created only through the
 * admin-checked RPC; this function never publishes a product.
 */
export async function processImportBatch(
  supabase: TypedSupabase,
  batchId: string,
  timeBudgetMs = DEFAULT_TIME_BUDGET_MS,
): Promise<ImportPassResult> {
  const { data: batch, error: batchError } = await supabase
    .from("catalog_import_batches")
    .select("*")
    .eq("id", batchId)
    .maybeSingle();

  if (batchError) {
    return { progress: null, error: batchError.message };
  }
  if (!batch) {
    return { progress: null, error: "Import batch not found." };
  }

  if (batch.status === "queued") {
    const { error } = await supabase
      .from("catalog_import_batches")
      .update({ status: "processing", error: null })
      .eq("id", batchId)
      .eq("status", "queued");
    if (error) {
      return { progress: null, error: error.message };
    }
    batch.status = "processing";
  }

  if (batch.status !== "processing") {
    return {
      progress: await getImportProgress(supabase, batchId),
      error: null,
    };
  }

  let archive: Uint8Array;
  try {
    archive = await downloadArchive(supabase, batch);
  } catch (error) {
    const message = errorMessage(error, "Could not download the ZIP archive.");
    await markBatchFailed(supabase, batchId, message);
    return { progress: null, error: message };
  }

  const startedAt = Date.now();
  const aiConfigured = batch.ai_enabled && isCatalogAiConfigured();
  let aiCalls = 0;

  // DeliveryHobe batches: build the exact-fingerprint index first so photos
  // with random names can still be recognised. Bounded per pass and
  // resumable, so a large batch finishes indexing over a few worker calls.
  let sourceContext: SourceMatchContext | null = null;
  if (batch.source_provider === "deliveryhobe") {
    const indexResult = await indexSourceProductHashes(
      supabase,
      batchId,
      Math.max(4_000, Math.min(9_000, Math.floor(timeBudgetMs / 2))),
    );
    if (!indexResult.complete) {
      await supabase
        .from("catalog_import_batches")
        .update({ source_match_stage: "indexing" })
        .eq("id", batchId);
      return {
        progress: await getImportProgress(supabase, batchId),
        error: null,
      };
    }
    await supabase
      .from("catalog_import_batches")
      .update({ source_match_stage: "matching" })
      .eq("id", batchId);
    sourceContext = await loadSourceMatchContext(supabase, batchId);
  }

  while (Date.now() - startedAt < timeBudgetMs) {
    const { data: claimedData, error: claimError } = await supabase.rpc(
      "claim_catalog_import_entries",
      {
        p_batch_id: batchId,
        p_limit: CLAIM_CHUNK_SIZE,
        p_max_attempts: 3,
      },
    );

    if (claimError) {
      return {
        progress: await getImportProgress(supabase, batchId),
        error: claimError.message,
      };
    }

    const claimed = parseClaimed(claimedData);
    if (claimed.length === 0) {
      break;
    }

    for (const entry of claimed) {
      const shouldUseAi =
        aiConfigured &&
        aiCalls < MAX_AI_CALLS_PER_PASS &&
        Date.now() - startedAt < timeBudgetMs;

      try {
        const images = extractZipImages(archive, [
          {
            filePath: entry.file_path,
            archivePath: entry.zip_entry_path,
          },
        ]);
        const image = images.get(entry.file_path);
        if (!image) {
          throw new Error("The image could not be extracted from the ZIP.");
        }

        if (!entry.category_id) {
          throw new Error(
            "No category is mapped for this image. Choose a category first.",
          );
        }

        // DeliveryHobe match: create the draft from the linked product so
        // name, price, description and tags are already correct.
        if (sourceContext && sourceContext.candidates.length > 0) {
          let matchedSourceId =
            sourceContext.explicitByEntryId.get(entry.id) ?? null;
          let matchKind: "explicit" | "filename" | "folder" | "hash" | "name" | null =
            matchedSourceId ? "explicit" : null;
          let matchScore = matchedSourceId ? 100 : 0;

          if (!matchedSourceId) {
            const match = matchSourceProduct(
              {
                filePath: entry.file_path,
                fileName: entry.file_name,
                sha256: image.sha256,
              },
              sourceContext.candidates,
            );
            if (match) {
              const row = sourceContext.rowByExternalId.get(match.externalId);
              if (row) {
                matchedSourceId = row.id;
                matchKind = match.kind;
                matchScore = match.score;
              }
            }
          }

          if (matchedSourceId) {
            const objectPath = `catalog/imports/${image.sha256.slice(0, 2)}/${image.sha256}.${image.extension}`;
            const { error: uploadError } = await supabase.storage
              .from(PRODUCT_IMAGE_BUCKET)
              .upload(objectPath, Buffer.from(image.data), {
                contentType: image.mime,
                cacheControl: "31536000",
                upsert: false,
              });

            if (
              uploadError &&
              !/already exists|duplicate/i.test(uploadError.message)
            ) {
              throw new Error(`Image upload failed: ${uploadError.message}`);
            }

            const { data: publicUrlData } = supabase.storage
              .from(PRODUCT_IMAGE_BUCKET)
              .getPublicUrl(objectPath);

            const { error: matchedDraftError } = await supabase.rpc(
              "create_catalog_import_draft_from_source",
              {
                p_entry_id: entry.id,
                p_source_product_id: matchedSourceId,
                p_image_url: publicUrlData.publicUrl,
                p_image_sha256: image.sha256,
                p_price_override: null,
              },
            );

            if (matchedDraftError) {
              throw new Error(matchedDraftError.message);
            }

            await supabase
              .from("catalog_import_entries")
              .update({
                image_width: image.width,
                image_height: image.height,
                mime_type: image.mime,
                match_kind: matchKind,
                match_score: matchScore,
              })
              .eq("id", entry.id);
          } else {
            throw new Error(
              "This photo did not match any linked DeliveryHobe product. Add an explicit image column in the links CSV, or check that the photo is from one of the linked products.",
            );
          }
          continue;
        }

        const fallbackName =
          humanizeFileLabel(entry.file_name) ||
          entry.category_path.split(" / ").pop()?.trim() ||
          "Imported Product";

        let name = fallbackName;
        let brand: string | null = null;
        let description: string | null = null;
        let tags = normaliseTags(entry.category_path.split(" / "));

        if (shouldUseAi) {
          aiCalls += 1;
          const suggestion = await recognizeProductImage(
            image.data,
            image.mime,
            {
              fileName: entry.file_name,
              categoryPath: entry.category_path,
              archiveName: batch.archive_name,
            },
          );
          if (suggestion) {
            name = suggestion.name ?? fallbackName;
            brand = suggestion.brand;
            description = suggestion.description;
            tags = normaliseTags([
              ...tags,
              ...suggestion.tags,
            ]);
          }
        }

        const objectPath = `catalog/imports/${image.sha256.slice(0, 2)}/${image.sha256}.${image.extension}`;
        const { error: uploadError } = await supabase.storage
          .from(PRODUCT_IMAGE_BUCKET)
          .upload(objectPath, Buffer.from(image.data), {
            contentType: image.mime,
            cacheControl: "31536000",
            upsert: false,
          });

        if (
          uploadError &&
          !/already exists|duplicate/i.test(uploadError.message)
        ) {
          throw new Error(`Image upload failed: ${uploadError.message}`);
        }

        const { data: publicUrlData } = supabase.storage
          .from(PRODUCT_IMAGE_BUCKET)
          .getPublicUrl(objectPath);

        const prefixSource =
          entry.category_path.split(" / ").pop() ?? batch.source_category_name;

        const { data: draftData, error: draftError } = await supabase.rpc(
          "create_catalog_import_draft",
          {
            p_entry_id: entry.id,
            p_name: name,
            p_category_id: entry.category_id,
            p_image_url: publicUrlData.publicUrl,
            p_image_sha256: image.sha256,
            p_brand: brand,
            p_description: description,
            p_tags: tags,
            p_sku_prefix: categorySkuPrefix(prefixSource),
            p_unit_label: "1 pc",
          },
        );

        if (draftError) {
          throw new Error(draftError.message);
        }

        if (!draftData) {
          throw new Error("Draft creation returned no result.");
        }

        await supabase
          .from("catalog_import_entries")
          .update({
            image_width: image.width,
            image_height: image.height,
            mime_type: image.mime,
          })
          .eq("id", entry.id);
      } catch (error) {
        await markEntryFailed(
          supabase,
          entry.id,
          errorMessage(error, "This image could not be imported."),
        );
      }
    }

    await supabase.rpc("refresh_catalog_import_batch", {
      p_batch_id: batchId,
    });
  }

  const progress = await getImportProgress(supabase, batchId);
  if (!progress || progress.status !== "processing") {
    clearCachedArchive(batchId);
  }

  return { progress, error: null };
}
