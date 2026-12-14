import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth/require-admin";
import {
  CatalogZipError,
  inspectZipArchive,
  MAX_ARCHIVE_BYTES,
} from "@/lib/catalog/zip";
import { ensureImportCategoryPaths } from "@/lib/catalog/importSetup";
import { isCatalogAiConfigured } from "@/lib/catalog/ai";
import type { CatalogImportEntryInsert } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 60;

const ARCHIVE_BUCKET = "catalog-imports";
const MAX_NAME_LENGTH = 180;
const ENTRY_CHUNK = 200;

function errorResponse(
  message: string,
  status: number,
  extra: Record<string, unknown> = {},
) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export async function POST(request: Request) {
  const { supabase, user } = await requireAdmin();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse("The upload could not be read. Try again.", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return errorResponse("Choose a ZIP archive to upload.", 400);
  }

  if (file.size <= 0) {
    return errorResponse("The ZIP file is empty.", 400);
  }
  if (file.size > MAX_ARCHIVE_BYTES) {
    return errorResponse(
      "The ZIP file is larger than 150 MB. Split the photos into smaller archives.",
      413,
    );
  }

  const archiveName = file.name.slice(0, MAX_NAME_LENGTH) || "catalog.zip";
  if (!/\.zip$/i.test(archiveName)) {
    return errorResponse("Only .zip archives can be imported.", 400);
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  const archiveSha256 = createHash("sha256").update(buffer).digest("hex");

  const { data: existingBatch } = await supabase
    .from("catalog_import_batches")
    .select("id, status, archive_name, created_at")
    .eq("archive_sha256", archiveSha256)
    .maybeSingle();

  if (existingBatch) {
    return errorResponse(
      `This exact ZIP was already uploaded as “${existingBatch.archive_name}”. Open its import history instead of importing it twice.`,
      409,
      { batchId: existingBatch.id },
    );
  }

  let listing;
  try {
    listing = inspectZipArchive(buffer, archiveName);
  } catch (error) {
    if (error instanceof CatalogZipError) {
      return errorResponse(error.message, 400);
    }
    return errorResponse(
      "The ZIP archive could not be inspected. It may be corrupt.",
      400,
    );
  }

  let categoryByPath: Map<string, string>;
  try {
    const uniquePaths = [
      ...new Map(
        listing.entries.map((entry) => [
          entry.categoryPath,
          entry.categorySegments,
        ]),
      ).values(),
    ];
    categoryByPath = await ensureImportCategoryPaths(supabase, uniquePaths);
  } catch (error) {
    return errorResponse(
      `Categories could not be prepared. Apply migration 041 first if you have not. ${
        error instanceof Error ? error.message : ""
      }`.trim(),
      503,
    );
  }

  const unmapped = listing.entries.find(
    (entry) => !categoryByPath.get(entry.categoryPath),
  );
  if (unmapped) {
    return errorResponse(
      `The folder “${unmapped.categoryPath}” could not be mapped to a category. Try renaming the folder or create the category manually.`,
      422,
    );
  }

  const archivePath = `imports/${archiveSha256}.zip`;
  const uploadResult = await supabase.storage
    .from(ARCHIVE_BUCKET)
    .upload(archivePath, Buffer.from(buffer), {
      contentType: "application/zip",
      cacheControl: "0",
      upsert: true,
    });

  if (uploadResult.error) {
    return errorResponse(
      `The ZIP could not be stored. Apply migration 041 so the private “catalog-imports” bucket exists. (${uploadResult.error.message})`,
      503,
    );
  }

  const aiRequested =
    form.get("ai") === "true" && isCatalogAiConfigured();

  const { data: batch, error: batchError } = await supabase
    .from("catalog_import_batches")
    .insert({
      created_by: user.id,
      archive_name: archiveName,
      archive_path: archivePath,
      archive_size: buffer.byteLength,
      archive_sha256: archiveSha256,
      status: "mapping",
      source_category_name: listing.archiveCategoryName,
      ai_enabled: aiRequested,
      total_entries: listing.entries.length,
    })
    .select("id")
    .single();

  if (batchError || !batch) {
    const duplicate = batchError?.code === "23505";
    return errorResponse(
      duplicate
        ? "This ZIP was already imported in another tab. Open import history."
        : `The import batch could not be created. Apply migration 041 first if you have not. (${batchError?.message ?? "unknown error"})`,
      duplicate ? 409 : 503,
    );
  }

  const entryRows: CatalogImportEntryInsert[] = listing.entries.map(
    (entry) => ({
      batch_id: batch.id,
      file_path: entry.filePath,
      zip_entry_path: entry.archivePath,
      file_name: entry.fileName,
      category_path: entry.categoryPath,
      category_id: categoryByPath.get(entry.categoryPath) ?? null,
      file_size: entry.fileSize,
      status: "pending",
    }),
  );

  for (let index = 0; index < entryRows.length; index += ENTRY_CHUNK) {
    const chunk = entryRows.slice(index, index + ENTRY_CHUNK);
    const { error: entriesError } = await supabase
      .from("catalog_import_entries")
      .insert(chunk);

    if (entriesError) {
      await supabase.from("catalog_import_batches").delete().eq("id", batch.id);
      await supabase.storage.from(ARCHIVE_BUCKET).remove([archivePath]);
      return errorResponse(
        `The image list could not be saved: ${entriesError.message}`,
        500,
      );
    }
  }

  return NextResponse.json({
    batchId: batch.id,
    archiveName,
    images: listing.entries.length,
    ignoredFiles: listing.ignoredFiles,
    categoryPaths: [
      ...new Set(listing.entries.map((entry) => entry.categoryPath)),
    ],
  });
}
