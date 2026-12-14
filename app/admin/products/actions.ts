"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid, readDecimal, readInteger, readOptionalString, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { syncProductStatusFromStock } from "@/lib/products/sync-status";
import { friendlyDbError } from "@/lib/supabase/errors";
import { slugify } from "@/lib/text/slug";
import type { Database, ProductStatus } from "@/types/database";

const PRODUCT_STATUSES: readonly ProductStatus[] = [
  "draft",
  "published",
  "out_of_stock",
  "unavailable",
  "discontinued",
];

const MAX_NAME = 160;
const MAX_SKU = 60;
const MAX_UNIT = 40;
const MAX_DESCRIPTION = 4000;
const MAX_PRICE = 1_000_000;

function parseStatus(value: string): ProductStatus | null {
  return (PRODUCT_STATUSES as readonly string[]).includes(value)
    ? (value as ProductStatus)
    : null;
}

async function buildUniqueSlug(
  supabase: SupabaseClient<Database>,
  name: string,
  ignoreId: string | null,
): Promise<string> {
  const base = slugify(name) || "product";
  let candidate = base;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { data, error } = await supabase
      .from("products")
      .select("id")
      .eq("slug", candidate)
      .neq("id", ignoreId ?? "00000000-0000-0000-0000-000000000000")
      .limit(1);

    if (error) {
      throw new Error(friendlyDbError(error));
    }

    if (!data || data.length === 0) {
      return candidate;
    }

    candidate = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }

  return `${base}-${Date.now().toString(36)}`;
}

const PRODUCT_IMAGES_BUCKET = "product-images";

/** Storage object path for a public product-images URL, or null. */
function productImageStoragePath(url: string | null | undefined): string | null {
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
    const path = decodeURIComponent(
      parsed.pathname.slice(index + marker.length),
    );
    return path.length > 0 ? path : null;
  } catch {
    return null;
  }
}

/**
 * Best-effort removal of a replaced/removed product image. Runs only
 * after a successful save, so a cancelled edit never deletes the blob
 * the saved product still references. Failures leave an orphan behind
 * but never fail the save itself.
 */
async function removeProductImageIfOwned(
  supabase: SupabaseClient<Database>,
  url: string | null | undefined,
): Promise<void> {
  const path = productImageStoragePath(url);
  if (!path) {
    return;
  }
  await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
}

export async function saveProduct(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();

  const id = readOptionalString(formData, "id");
  if (id && !isUuid(id)) {
    return { error: "Invalid product id.", success: null };
  }

  const name = readString(formData, "name");
  if (name.length < 2 || name.length > MAX_NAME) {
    return {
      error: `Product name must be 2–${MAX_NAME} characters.`,
      success: null,
    };
  }

  const skuInput = readOptionalString(formData, "sku");
  if (skuInput && skuInput.length > MAX_SKU) {
    return { error: "SKU is too long.", success: null };
  }

  const unitLabel = readOptionalString(formData, "unit_label") ?? "1 pc";
  if (unitLabel.length > MAX_UNIT) {
    return { error: "Unit label is too long.", success: null };
  }

  const sellingPrice = readDecimal(formData, "selling_price");
  if (
    sellingPrice === null ||
    sellingPrice < 0 ||
    sellingPrice > MAX_PRICE
  ) {
    return { error: "Enter a valid selling price in BDT.", success: null };
  }

  const status = parseStatus(readString(formData, "status"));
  if (!status) {
    return { error: "Choose a valid product status.", success: null };
  }

  const lowStockThreshold = readInteger(formData, "low_stock_threshold");
  if (
    lowStockThreshold === null ||
    lowStockThreshold < 0 ||
    lowStockThreshold > 1_000_000
  ) {
    return {
      error: "Low stock threshold must be a whole number of 0 or more.",
      success: null,
    };
  }

  const categoryId = readOptionalString(formData, "category_id");
  if (categoryId && !isUuid(categoryId)) {
    return { error: "Choose a valid category.", success: null };
  }

  const description = readString(formData, "description");
  if (description.length > MAX_DESCRIPTION) {
    return { error: "Description is too long.", success: null };
  }

  const imageUrl = readOptionalString(formData, "image_url");
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
    return { error: "Image URL must start with http or https.", success: null };
  }

  const brand = readOptionalString(formData, "brand");
  if (brand && brand.length > 120) {
    return { error: "Brand must be 120 characters or fewer.", success: null };
  }

  const tags: string[] = [];
  for (const rawTag of (readOptionalString(formData, "tags") ?? "").split(",")) {
    const tag = rawTag.trim().toLowerCase().slice(0, 40);
    if (tag.length >= 2 && !tags.includes(tag)) {
      tags.push(tag);
    }
    if (tags.length >= 12) {
      break;
    }
  }

  const existingSlug = readOptionalString(formData, "slug");
  const slug = existingSlug || (await buildUniqueSlug(supabase, name, id));

  // Migration 041 fields are additive. Probe once so saving a product keeps
  // working on projects that have not run it yet.
  const catalogFieldsProbe = await supabase
    .from("products")
    .select("brand, tags")
    .limit(1);

  const values: {
    name: string;
    sku: string | null;
    slug: string;
    description: string | null;
    category_id: string | null;
    image_url: string | null;
    unit_label: string;
    selling_price: number;
    status: ProductStatus;
    low_stock_threshold: number;
    brand?: string | null;
    tags?: string[];
  } = {
    name,
    sku: skuInput,
    slug,
    description: description || null,
    category_id: categoryId,
    image_url: imageUrl,
    unit_label: unitLabel,
    selling_price: sellingPrice,
    status,
    low_stock_threshold: lowStockThreshold,
  };

  if (!catalogFieldsProbe.error) {
    values.brand = brand || null;
    values.tags = tags;
  }

  if (id) {
    const { data: current } = await supabase
      .from("products")
      .select("image_url")
      .eq("id", id)
      .maybeSingle();
    const previousImageUrl = current?.image_url ?? null;

    const { data: updatedRows, error } = await supabase
      .from("products")
      .update(values)
      .eq("id", id)
      .select("id");

    if (error) {
      return { error: friendlyDbError(error), success: null };
    }

    if (!updatedRows || updatedRows.length === 0) {
      return {
        error: "This product no longer exists. Refresh the product list.",
        success: null,
      };
    }

    await syncProductStatusFromStock(supabase, id);

    if (previousImageUrl && previousImageUrl !== imageUrl) {
      await removeProductImageIfOwned(supabase, previousImageUrl);
    }

    revalidatePath("/admin/products");
    revalidatePath(`/admin/products/${id}`);
    revalidatePath("/");
    redirect(`/admin/products/${id}?saved=1`);
  }

  const { data, error } = await supabase
    .from("products")
    .insert(values)
    .select("id")
    .single();

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  await syncProductStatusFromStock(supabase, data.id);

  revalidatePath("/admin/products");
  revalidatePath("/");
  redirect(`/admin/products/${data.id}?saved=1`);
}

export async function createCategory(
  name: string,
  parentId: string | null = null,
): Promise<{
  error: string | null;
  category: { id: string; name: string } | null;
}> {
  const { supabase } = await requireAdmin();
  const trimmed = name.trim();

  if (trimmed.length < 2 || trimmed.length > 60) {
    return {
      error: "Category name must be 2–60 characters.",
      category: null,
    };
  }

  let parentName = "";
  if (parentId) {
    if (!isUuid(parentId)) {
      return { error: "Choose a valid parent category.", category: null };
    }
    const { data: parent } = await supabase
      .from("categories")
      .select("id, name")
      .eq("id", parentId)
      .maybeSingle();
    if (!parent) {
      return {
        error: "The parent category no longer exists.",
        category: null,
      };
    }
    parentName = parent.name;
  }

  const baseSlug =
    slugify([parentName, trimmed].filter(Boolean).join("-")) ||
    slugify(trimmed);
  if (!baseSlug) {
    return {
      error: "Use letters or numbers in the category name.",
      category: null,
    };
  }

  let slug = baseSlug;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { data: existing } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();

    if (!existing) {
      break;
    }

    slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  let sortQuery = supabase
    .from("categories")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1);

  if (parentId) {
    sortQuery = sortQuery.eq("parent_id", parentId);
  }

  const { data: last } = await sortQuery.maybeSingle();

  const insertValues: {
    name: string;
    slug: string;
    sort_order: number;
    parent_id?: string;
  } = {
    name: trimmed,
    slug,
    sort_order: (last?.sort_order ?? 0) + 10,
  };

  // Only send parent_id when nesting so quick-add keeps working on projects
  // that have not applied migration 041 yet.
  if (parentId) {
    insertValues.parent_id = parentId;
  }

  const { data, error } = await supabase
    .from("categories")
    .insert(insertValues)
    .select("id, name")
    .single();

  if (error) {
    if (
      parentId &&
      (error.code === "42703" || error.code === "PGRST204")
    ) {
      return {
        error:
          "Nested categories need migration 041. Apply it, or clear the parent selection to add a top-level category.",
        category: null,
      };
    }

    if (error.code === "23505") {
      return {
        error: "A category with that name already exists.",
        category: null,
      };
    }

    return { error: friendlyDbError(error), category: null };
  }

  revalidatePath("/admin/products", "layout");
  return { error: null, category: { id: data.id, name: data.name } };
}
