"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid } from "@/lib/forms/parse";
import { friendlyDbError } from "@/lib/supabase/errors";

export type ImportActionResult = {
  error: string | null;
  success: string | null;
};

function revalidateImport(batchId?: string): void {
  revalidatePath("/admin/import-studio");
  if (batchId) {
    revalidatePath(`/admin/import-studio/${batchId}`);
  }
}

export async function saveImportMapping(
  batchId: string,
  mappings: Array<{ path: string; categoryId: string }>,
): Promise<ImportActionResult> {
  const { supabase } = await requireAdmin();

  if (!isUuid(batchId)) {
    return { error: "Invalid import batch.", success: null };
  }

  const { data: batch, error: batchError } = await supabase
    .from("catalog_import_batches")
    .select("id, status")
    .eq("id", batchId)
    .maybeSingle();

  if (batchError) {
    return { error: friendlyDbError(batchError), success: null };
  }
  if (!batch) {
    return { error: "This import batch no longer exists.", success: null };
  }
  if (batch.status !== "mapping") {
    return {
      error:
        "Category mapping can only change before image processing starts.",
      success: null,
    };
  }

  if (mappings.length === 0) {
    return { error: "No category mappings were supplied.", success: null };
  }
  if (mappings.some((mapping) => !mapping.path.trim())) {
    return { error: "A category path is missing.", success: null };
  }
  if (
    mappings.some(
      (mapping) => !mapping.categoryId || !isUuid(mapping.categoryId),
    )
  ) {
    return {
      error: "Choose a valid category for every folder path.",
      success: null,
    };
  }

  const categoryIds = [...new Set(mappings.map((mapping) => mapping.categoryId))];
  const { data: categories, error: categoryError } = await supabase
    .from("categories")
    .select("id")
    .in("id", categoryIds);

  if (categoryError) {
    return { error: friendlyDbError(categoryError), success: null };
  }

  const validIds = new Set((categories ?? []).map((category) => category.id));
  const invalid = categoryIds.find((categoryId) => !validIds.has(categoryId));
  if (invalid) {
    return {
      error: "One of the selected categories no longer exists. Refresh and retry.",
      success: null,
    };
  }

  const uniqueMappings = new Map(
    mappings.map((mapping) => [mapping.path, mapping.categoryId]),
  );

  for (const [path, categoryId] of uniqueMappings) {
    const { error } = await supabase
      .from("catalog_import_entries")
      .update({ category_id: categoryId })
      .eq("batch_id", batchId)
      .eq("category_path", path);

    if (error) {
      return { error: friendlyDbError(error), success: null };
    }
  }

  const { count: unmapped, error: unmappedError } = await supabase
    .from("catalog_import_entries")
    .select("id", { count: "exact", head: true })
    .eq("batch_id", batchId)
    .is("category_id", null);

  if (unmappedError) {
    return { error: friendlyDbError(unmappedError), success: null };
  }
  if ((unmapped ?? 0) > 0) {
    return {
      error: `${unmapped} image${unmapped === 1 ? "" : "s"} still have no category. Map every folder before starting.`,
      success: null,
    };
  }

  revalidateImport(batchId);
  return { error: null, success: "Category mapping saved." };
}

export async function startImportBatch(
  batchId: string,
): Promise<ImportActionResult> {
  const { supabase } = await requireAdmin();

  if (!isUuid(batchId)) {
    return { error: "Invalid import batch.", success: null };
  }

  const [batchResult, unmappedResult, entryCountResult] = await Promise.all([
    supabase
      .from("catalog_import_batches")
      .select("id, status")
      .eq("id", batchId)
      .maybeSingle(),
    supabase
      .from("catalog_import_entries")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", batchId)
      .is("category_id", null),
    supabase
      .from("catalog_import_entries")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", batchId),
  ]);

  if (batchResult.error) {
    return { error: friendlyDbError(batchResult.error), success: null };
  }
  if (!batchResult.data) {
    return { error: "This import batch no longer exists.", success: null };
  }
  if (batchResult.data.status !== "mapping") {
    return {
      error: "This batch has already been started.",
      success: null,
    };
  }
  if (unmappedResult.error) {
    return { error: friendlyDbError(unmappedResult.error), success: null };
  }
  if ((unmappedResult.count ?? 0) > 0) {
    return {
      error:
        "Map every folder to a category before starting. Nothing has been processed yet.",
      success: null,
    };
  }
  if ((entryCountResult.count ?? 0) === 0) {
    return {
      error: "This batch has no images. Delete it and upload the ZIP again.",
      success: null,
    };
  }

  const { error } = await supabase
    .from("catalog_import_batches")
    .update({ status: "queued", error: null })
    .eq("id", batchId)
    .eq("status", "mapping");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  revalidateImport(batchId);
  return {
    error: null,
    success:
      "Processing started. Drafts are created automatically; publishing still needs your approval.",
  };
}

export async function retryImportBatch(
  batchId: string,
): Promise<ImportActionResult> {
  const { supabase } = await requireAdmin();

  if (!isUuid(batchId)) {
    return { error: "Invalid import batch.", success: null };
  }

  const { data: batch, error: batchError } = await supabase
    .from("catalog_import_batches")
    .select("id, status")
    .eq("id", batchId)
    .maybeSingle();

  if (batchError) {
    return { error: friendlyDbError(batchError), success: null };
  }
  if (!batch) {
    return { error: "This import batch no longer exists.", success: null };
  }
  const { error: retryError } = await supabase.rpc(
    "retry_failed_catalog_import_entries",
    { p_batch_id: batchId },
  );

  if (retryError) {
    return { error: friendlyDbError(retryError), success: null };
  }

  revalidateImport(batchId);
  return {
    error: null,
    success: "Failed images queued for another attempt.",
  };
}

export async function cancelImportBatch(
  batchId: string,
): Promise<ImportActionResult> {
  const { supabase } = await requireAdmin();

  if (!isUuid(batchId)) {
    return { error: "Invalid import batch.", success: null };
  }

  const { error } = await supabase
    .from("catalog_import_batches")
    .update({ status: "cancelled", completed_at: new Date().toISOString() })
    .eq("id", batchId)
    .in("status", ["mapping", "queued", "processing", "failed"]);

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  revalidateImport(batchId);
  return {
    error: null,
    success: "Import cancelled. Drafts already created are kept for review.",
  };
}
