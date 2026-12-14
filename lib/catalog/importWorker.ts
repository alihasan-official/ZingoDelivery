import type { SupabaseClient } from "@supabase/supabase-js";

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
import { extractZipImages, humanizeFileLabel } from "@/lib/catalog/zip";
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
