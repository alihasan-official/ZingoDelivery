"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { validateProductForPublish } from "@/lib/catalog/validation";
import { isUuid } from "@/lib/forms/parse";
import { friendlyDbError } from "@/lib/supabase/errors";
import type { Database, ProductStatus } from "@/types/database";

const MAX_IDS = 100;
const MAX_NAME = 160;
const MAX_SKU = 60;
const MAX_DESCRIPTION = 4000;
const MAX_BRAND = 120;
const MAX_PRICE = 1_000_000;
const MAX_STOCK = 1_000_000;
const PRODUCT_IMAGES_BUCKET = "product-images";

export type BulkRowResult = {
  productId: string;
  name: string;
  success: boolean;
  errors: string[];
  warnings: string[];
};

export type BulkStockResult = {
  error: string | null;
  warning: string | null;
};

export type UpdateBulkProductInput = {
  id: string;
  name: string;
  sku: string;
  sellingPrice: number;
  description: string;
  categoryId: string | null;
  imageUrl: string;
  brand: string;
  tags: string[];
  stock: number | null;
};

export type BulkDraftPatch = {
  ids: string[];
  price?: number;
  categoryId?: string | null;
  stock?: number;
};

function sanitizeIds(ids: string[]): string[] | null {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS) {
    return null;
  }
  const unique = [...new Set(ids)];
  if (unique.some((id) => !isUuid(id))) {
    return null;
  }
  return unique;
}

function productImageStoragePath(url: string | null): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    const marker = `/${PRODUCT_IMAGES_BUCKET}/`;
    const index = parsed.pathname.indexOf(marker);
    if (index === -1) {
      return null;
    }
    const path = decodeURIComponent(parsed.pathname.slice(index + marker.length));
    return path.length > 0 ? path : null;
  } catch {
    return null;
  }
}

async function removeUnusedProductImage(
  supabase: SupabaseClient<Database>,
  url: string | null,
  productId: string,
): Promise<void> {
  if (!url) {
    return;
  }
  const path = productImageStoragePath(url);
  if (!path) {
    return;
  }
  const { data: stillUsed } = await supabase
    .from("products")
    .select("id")
    .eq("image_url", url)
    .neq("id", productId)
    .limit(1);
  if (stillUsed && stillUsed.length > 0) {
    return;
  }
  await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
}

function cleanTags(tags: string[]): string[] {
  const cleaned: string[] = [];
  for (const value of tags) {
    const tag = String(value).trim().toLowerCase().slice(0, 40);
    if (tag.length >= 2 && !cleaned.includes(tag)) {
      cleaned.push(tag);
    }
    if (cleaned.length >= 12) {
      break;
    }
  }
  return cleaned;
}

async function setAvailableStock(
  supabase: SupabaseClient<Database>,
  productId: string,
  availableStock: number,
): Promise<BulkStockResult> {
  const { data: sources, error } = await supabase
    .from("inventory_sources")
    .select("id, source_type, purchase_cost, stock_qty, reserved_qty")
    .eq("product_id", productId);

  if (error) {
    return { error: friendlyDbError(error), warning: null };
  }

  const rows = sources ?? [];
  if (rows.length > 1) {
    return {
      error:
        "This product has multiple stock sources, so bulk stock was not changed. Edit it in the product page instead.",
      warning: null,
    };
  }

  if (rows.length === 0) {
    const { error: insertError } = await supabase
      .from("inventory_sources")
      .insert({
        product_id: productId,
        source_type: "own",
        supplier_id: null,
        purchase_cost: 0,
        stock_qty: availableStock,
        reserved_qty: 0,
      });

    if (insertError) {
      return { error: friendlyDbError(insertError), warning: null };
    }

    return {
      error: null,
      warning:
        "Stock saved as an own-warehouse source with placeholder purchase cost ৳0. Set the real cost before using profit reports.",
    };
  }

  const source = rows[0];
  const nextStock = availableStock + source.reserved_qty;
  if (nextStock > MAX_STOCK) {
    return {
      error: "Stock is above the 1,000,000 unit limit.",
      warning: null,
    };
  }

  const { error: updateError } = await supabase
    .from("inventory_sources")
    .update({ stock_qty: nextStock })
    .eq("id", source.id)
    .eq("product_id", productId);

  if (updateError) {
    return { error: friendlyDbError(updateError), warning: null };
  }

  return { error: null, warning: null };
}

function revalidateBulkSurfaces(productIds: string[], batchIds: string[] = []): void {
  revalidatePath("/admin/products/bulk");
  revalidatePath("/admin/products");
  revalidatePath("/");
  for (const id of productIds.slice(0, 100)) {
    revalidatePath(`/admin/products/${id}`);
  }
  for (const id of batchIds.slice(0, 30)) {
    revalidatePath(`/admin/import-studio/${id}`);
  }
  revalidatePath("/admin/import-studio");
}

export async function updateBulkProduct(
  input: UpdateBulkProductInput,
): Promise<BulkRowResult> {
  const { supabase } = await requireAdmin();
  const errors: string[] = [];
  const warnings: string[] = [];

  const result: BulkRowResult = {
    productId: input.id,
    name: input.name,
    success: false,
    errors,
    warnings,
  };

  if (!isUuid(input.id)) {
    errors.push("Invalid product id.");
    return result;
  }

  const name = input.name.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > MAX_NAME) {
    errors.push(`Name must be 2–${MAX_NAME} characters.`);
  }

  const sku = input.sku.trim();
  if (sku.length > MAX_SKU) {
    errors.push("SKU is too long.");
  }

  if (
    !Number.isFinite(input.sellingPrice) ||
    input.sellingPrice < 0 ||
    input.sellingPrice > MAX_PRICE
  ) {
    errors.push("Selling price must be between ৳0 and ৳1,000,000.");
  }

  if (input.description.length > MAX_DESCRIPTION) {
    errors.push("Description is too long.");
  }

  if (input.brand.length > MAX_BRAND) {
    errors.push("Brand is too long.");
  }

  if (input.imageUrl && !/^https?:\/\//i.test(input.imageUrl)) {
    errors.push("Image must be a valid http(s) URL.");
  }

  if (input.categoryId && !isUuid(input.categoryId)) {
    errors.push("Choose a valid category.");
  }

  if (input.stock === null || !Number.isInteger(input.stock) || input.stock < 0) {
    errors.push("Stock must be a whole number of 0 or more.");
  } else if (input.stock > MAX_STOCK) {
    errors.push("Stock is above the 1,000,000 unit limit.");
  }

  if (errors.length > 0) {
    return result;
  }

  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id, status, image_url")
    .eq("id", input.id)
    .maybeSingle();

  if (productError) {
    errors.push(friendlyDbError(productError));
    return result;
  }
  if (!product) {
    errors.push("This product no longer exists.");
    return result;
  }
  if (product.status !== "draft") {
    errors.push(
      "Bulk editing is limited to drafts. Use the full product page for a live product.",
    );
    return result;
  }

  if (input.categoryId) {
    const { data: category } = await supabase
      .from("categories")
      .select("id")
      .eq("id", input.categoryId)
      .maybeSingle();
    if (!category) {
      errors.push("The selected category no longer exists.");
      return result;
    }
  }

  if (sku) {
    const { data: duplicateSku } = await supabase
      .from("products")
      .select("id")
      .eq("sku", sku)
      .neq("id", input.id)
      .limit(1);
    if (duplicateSku && duplicateSku.length > 0) {
      errors.push("That SKU is already used by another product.");
      return result;
    }
  }

  const imageUrl = input.imageUrl || null;
  const previousImage = product.image_url;

  const { data: updated, error: updateError } = await supabase
    .from("products")
    .update({
      name,
      sku: sku || null,
      selling_price: input.sellingPrice,
      description: input.description.trim()
        ? input.description.trim()
        : null,
      category_id: input.categoryId,
      image_url: imageUrl,
      brand: input.brand.trim() || null,
      tags: cleanTags(input.tags),
    })
    .eq("id", input.id)
    .eq("status", "draft")
    .select("id");

  if (updateError) {
    errors.push(friendlyDbError(updateError));
    return result;
  }
  if (!updated || updated.length === 0) {
    errors.push(
      "This product changed status before it could be saved. Refresh and retry.",
    );
    return result;
  }

  const stockResult = await setAvailableStock(
    supabase,
    input.id,
    input.stock ?? 0,
  );
  if (stockResult.error) {
    errors.push(stockResult.error);
    return result;
  }
  if (stockResult.warning) {
    warnings.push(stockResult.warning);
  }

  if (previousImage && previousImage !== imageUrl) {
    await removeUnusedProductImage(supabase, previousImage, input.id);
  }

  if (input.sellingPrice <= 0) {
    warnings.push("Price is still ৳0; publishing will be blocked until set.");
  }
  if (!input.categoryId) {
    warnings.push("No category selected.");
  }

  revalidateBulkSurfaces([input.id]);
  result.success = true;
  result.name = name;
  return result;
}

export async function bulkUpdateDrafts(
  patch: BulkDraftPatch,
): Promise<BulkRowResult[]> {
  const { supabase } = await requireAdmin();
  const ids = sanitizeIds(patch.ids);
  if (!ids) {
    return [];
  }

  const hasPrice = patch.price !== undefined;
  const hasCategory = patch.categoryId !== undefined;
  const hasStock = patch.stock !== undefined;

  if (!hasPrice && !hasCategory && !hasStock) {
    return ids.map((id) => ({
      productId: id,
      name: "Selected product",
      success: false,
      errors: ["Choose at least one bulk field to apply."],
      warnings: [],
    }));
  }

  if (
    hasPrice &&
    (!Number.isFinite(patch.price) ||
      (patch.price ?? 0) < 0 ||
      (patch.price ?? 0) > MAX_PRICE)
  ) {
    return ids.map((id) => ({
      productId: id,
      name: "Selected product",
      success: false,
      errors: ["Bulk price must be between ৳0 and ৳1,000,000."],
      warnings: [],
    }));
  }

  if (hasStock && (!Number.isInteger(patch.stock) || (patch.stock ?? 0) < 0)) {
    return ids.map((id) => ({
      productId: id,
      name: "Selected product",
      success: false,
      errors: ["Bulk stock must be a whole number of 0 or more."],
      warnings: [],
    }));
  }

  if (hasCategory && patch.categoryId) {
    if (!isUuid(patch.categoryId)) {
      return ids.map((id) => ({
        productId: id,
        name: "Selected product",
        success: false,
        errors: ["Choose a valid bulk category."],
        warnings: [],
      }));
    }
    const { data: category } = await supabase
      .from("categories")
      .select("id")
      .eq("id", patch.categoryId)
      .maybeSingle();
    if (!category) {
      return ids.map((id) => ({
        productId: id,
        name: "Selected product",
        success: false,
        errors: ["The selected category no longer exists."],
        warnings: [],
      }));
    }
  }

  const { data: products, error: productsError } = await supabase
    .from("products")
    .select("id, name, status")
    .in("id", ids);

  if (productsError) {
    return ids.map((id) => ({
      productId: id,
      name: "Selected product",
      success: false,
      errors: [friendlyDbError(productsError)],
      warnings: [],
    }));
  }

  const byId = new Map((products ?? []).map((product) => [product.id, product]));
  const results: BulkRowResult[] = [];

  for (const id of ids) {
    const product = byId.get(id);
    if (!product) {
      results.push({
        productId: id,
        name: "Missing product",
        success: false,
        errors: ["This product no longer exists."],
        warnings: [],
      });
      continue;
    }
    if (product.status !== "draft") {
      results.push({
        productId: id,
        name: product.name,
        success: false,
        errors: ["Only drafts can be bulk edited."],
        warnings: [],
      });
      continue;
    }

    const errors: string[] = [];
    const warnings: string[] = [];

    const updateValues: {
      selling_price?: number;
      category_id?: string | null;
    } = {};
    if (hasPrice) {
      updateValues.selling_price = patch.price;
    }
    if (hasCategory) {
      updateValues.category_id = patch.categoryId ?? null;
    }

    if (Object.keys(updateValues).length > 0) {
      const { error } = await supabase
        .from("products")
        .update(updateValues)
        .eq("id", id)
        .eq("status", "draft");
      if (error) {
        errors.push(friendlyDbError(error));
      }
    }

    if (hasStock) {
      const stockResult = await setAvailableStock(
        supabase,
        id,
        patch.stock ?? 0,
      );
      if (stockResult.error) {
        errors.push(stockResult.error);
      }
      if (stockResult.warning) {
        warnings.push(stockResult.warning);
      }
    }

    results.push({
      productId: id,
      name: product.name,
      success: errors.length === 0,
      errors,
      warnings,
    });
  }

  revalidateBulkSurfaces(ids);
  return results;
}

export async function deleteDraftProducts(
  ids: string[],
): Promise<BulkRowResult[]> {
  const { supabase } = await requireAdmin();
  const safeIds = sanitizeIds(ids);
  if (!safeIds) {
    return [];
  }

  const { data: products, error } = await supabase
    .from("products")
    .select("id, name, status, image_url")
    .in("id", safeIds);

  if (error) {
    return safeIds.map((id) => ({
      productId: id,
      name: "Selected product",
      success: false,
      errors: [friendlyDbError(error)],
      warnings: [],
    }));
  }

  const byId = new Map((products ?? []).map((product) => [product.id, product]));
  const results: BulkRowResult[] = [];
  const touchedBatches = new Set<string>();

  // Migration 041 metadata is optional here: deletion still works before the
  // import tables exist, and a missing column simply skips batch bookkeeping.
  const batchByProduct = new Map<string, string>();
  const { data: batchRows } = await supabase
    .from("products")
    .select("id, import_batch_id")
    .in("id", safeIds);
  for (const row of batchRows ?? []) {
    if (row.import_batch_id) {
      batchByProduct.set(row.id, row.import_batch_id);
    }
  }

  for (const id of safeIds) {
    const product = byId.get(id);
    if (!product) {
      results.push({
        productId: id,
        name: "Missing product",
        success: false,
        errors: ["This product no longer exists."],
        warnings: [],
      });
      continue;
    }
    if (product.status !== "draft") {
      results.push({
        productId: id,
        name: product.name,
        success: false,
        errors: [
          "Only drafts can be deleted here. Live products are protected.",
        ],
        warnings: [],
      });
      continue;
    }

    const { data: deleted, error: deleteError } = await supabase
      .from("products")
      .delete()
      .eq("id", id)
      .eq("status", "draft")
      .select("id");

    if (deleteError) {
      results.push({
        productId: id,
        name: product.name,
        success: false,
        errors: [
          deleteError.code === "23503"
            ? "This draft is referenced by an order and cannot be deleted."
            : friendlyDbError(deleteError),
        ],
        warnings: [],
      });
      continue;
    }
    if (!deleted || deleted.length === 0) {
      results.push({
        productId: id,
        name: product.name,
        success: false,
        errors: ["This draft changed status and was not deleted."],
        warnings: [],
      });
      continue;
    }

    await removeUnusedProductImage(supabase, product.image_url, id);
    const batchId = batchByProduct.get(id);
    if (batchId) {
      touchedBatches.add(batchId);
    }
    results.push({
      productId: id,
      name: product.name,
      success: true,
      errors: [],
      warnings: [],
    });
  }

  const batchIds = [...touchedBatches];
  if (results.some((row) => row.success)) {
    await completeImportBatches(supabase, batchIds);
  }

  revalidateBulkSurfaces(safeIds, batchIds);
  return results;
}

async function completeImportBatches(
  supabase: SupabaseClient<Database>,
  batchIds: string[],
): Promise<void> {
  if (batchIds.length === 0) {
    return;
  }

  const { data: remainingDrafts, error } = await supabase
    .from("products")
    .select("import_batch_id")
    .in("import_batch_id", batchIds)
    .eq("status", "draft");

  if (error) {
    return;
  }

  const stillOpen = new Set(
    (remainingDrafts ?? [])
      .map((product) => product.import_batch_id)
      .filter((id): id is string => Boolean(id)),
  );
  const finished = batchIds.filter((id) => !stillOpen.has(id));

  if (finished.length === 0) {
    return;
  }

  await supabase
    .from("catalog_import_batches")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
    })
    .in("id", finished)
    .eq("status", "review");
}

export async function publishDraftProducts(
  ids: string[],
): Promise<BulkRowResult[]> {
  const { supabase } = await requireAdmin();
  const safeIds = sanitizeIds(ids);
  if (!safeIds) {
    return [];
  }

  const { data: products, error: productsError } = await supabase
    .from("products")
    .select("*")
    .in("id", safeIds);

  if (productsError) {
    return safeIds.map((id) => ({
      productId: id,
      name: "Selected product",
      success: false,
      errors: [friendlyDbError(productsError)],
      warnings: [],
    }));
  }

  const byId = new Map((products ?? []).map((product) => [product.id, product]));

  const [sourcesResult, skuResult] = await Promise.all([
    supabase
      .from("inventory_sources")
      .select("product_id, stock_qty, reserved_qty")
      .in("product_id", safeIds),
    (() => {
      const skus = (products ?? [])
        .map((product) => product.sku)
        .filter((sku): sku is string => Boolean(sku));
      if (skus.length === 0) {
        return Promise.resolve({
          data: [] as Array<{ id: string; sku: string | null }>,
          error: null,
        });
      }
      return supabase
        .from("products")
        .select("id, sku")
        .in("sku", skus);
    })(),
  ]);

  const availableByProduct = new Map<string, number>();
  for (const source of sourcesResult.data ?? []) {
    availableByProduct.set(
      source.product_id,
      (availableByProduct.get(source.product_id) ?? 0) +
        source.stock_qty -
        source.reserved_qty,
    );
  }

  const skuOwners = new Map<string, string[]>();
  for (const row of skuResult.data ?? []) {
    if (!row.sku) {
      continue;
    }
    const owners = skuOwners.get(row.sku) ?? [];
    owners.push(row.id);
    skuOwners.set(row.sku, owners);
  }

  const results: BulkRowResult[] = [];
  const touchedBatches = new Set<string>();

  for (const id of safeIds) {
    const product = byId.get(id);
    if (!product) {
      results.push({
        productId: id,
        name: "Missing product",
        success: false,
        errors: ["This product no longer exists."],
        warnings: [],
      });
      continue;
    }

    const errors: string[] = [];
    const warnings: string[] = [];

    if (product.status !== "draft") {
      errors.push("Only draft products can be published from this editor.");
    }

    const available = Math.max(0, availableByProduct.get(id) ?? 0);
    const validation = validateProductForPublish({
      name: product.name,
      sellingPrice: Number(product.selling_price),
      sku: product.sku,
      categoryId: product.category_id,
      imageUrl: product.image_url,
      availableStock: available,
    });
    errors.push(...validation.errors);
    warnings.push(...validation.warnings);

    if (!product.description?.trim()) {
      warnings.push("No description yet.");
    }

    if (product.sku) {
      const owners = skuOwners.get(product.sku) ?? [];
      if (owners.some((owner) => owner !== id)) {
        errors.push("SKU is duplicated on another product.");
      }
    }

    if (errors.length > 0) {
      results.push({
        productId: id,
        name: product.name,
        success: false,
        errors,
        warnings,
      });
      continue;
    }

    if (product.import_batch_id) {
      touchedBatches.add(product.import_batch_id);
    }

    const nextStatus: ProductStatus =
      available <= 0 ? "out_of_stock" : "published";

    const { data: updated, error: updateError } = await supabase
      .from("products")
      .update({ status: nextStatus })
      .eq("id", id)
      .eq("status", "draft")
      .select("id");

    if (updateError || !updated || updated.length === 0) {
      results.push({
        productId: id,
        name: product.name,
        success: false,
        errors: [
          updateError
            ? friendlyDbError(updateError)
            : "This product changed status before it could be published. Refresh and retry.",
        ],
        warnings,
      });
      continue;
    }

    if (available <= 0) {
      warnings.push(
        "Published as Out of stock. It becomes buyable when stock is added.",
      );
    }

    results.push({
      productId: id,
      name: product.name,
      success: true,
      errors: [],
      warnings,
    });
  }

  const batchIds = [...touchedBatches];
  if (results.some((result) => result.success)) {
    await completeImportBatches(supabase, batchIds);
  }

  revalidateBulkSurfaces(
    results.filter((result) => result.success).map((result) => result.productId),
    batchIds,
  );

  return results;
}
