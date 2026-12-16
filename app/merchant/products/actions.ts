"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireMerchant } from "@/lib/auth/require-merchant";
import {
  isUuid,
  readDecimal,
  readInteger,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { syncProductStatusFromStock } from "@/lib/products/sync-status";
import { friendlyDbError } from "@/lib/supabase/errors";
import { slugify } from "@/lib/text/slug";
import type { Database, ProductStatus } from "@/types/database";

const PRODUCT_STATUSES: readonly ProductStatus[] = [
  "draft",
  "published",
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
    const { data: taken, error } = await supabase.rpc("product_slug_taken", {
      p_slug: candidate,
      p_ignore: ignoreId,
    });

    if (error) {
      throw new Error(friendlyDbError(error));
    }

    if (!taken) {
      return candidate;
    }

    candidate = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }

  return `${base}-${Date.now().toString(36)}`;
}

function revalidateMerchantCatalog(productId?: string) {
  revalidatePath("/merchant");
  revalidatePath("/merchant/products");
  if (productId) {
    revalidatePath(`/merchant/products/${productId}`);
  }
  revalidatePath("/");
}

export async function saveMerchantProduct(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireMerchant();
  const { data: store } = await supabase
    .from("merchants")
    .select("id, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!store) {
    return {
      error: "Set up your store profile before adding products.",
      success: null,
    };
  }

  if (store.is_suspended) {
    return {
      error: "Your store is suspended. Catalog changes are disabled.",
      success: null,
    };
  }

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

  const stockQty = readInteger(formData, "stock_qty");
  if (stockQty === null || stockQty < 0 || stockQty > 1_000_000) {
    return {
      error: "Stock quantity must be a whole number of 0 or more.",
      success: null,
    };
  }

  const purchaseCost = readDecimal(formData, "purchase_cost") ?? 0;
  if (purchaseCost < 0 || purchaseCost > MAX_PRICE) {
    return { error: "Enter a valid cost price in BDT.", success: null };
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

  const existingSlug = readOptionalString(formData, "slug");
  const slug = existingSlug || (await buildUniqueSlug(supabase, name, id));

  const values = {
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
    merchant_id: store.id,
  };

  if (id) {
    const { data: source } = await supabase
      .from("inventory_sources")
      .select("id, reserved_qty")
      .eq("product_id", id)
      .eq("source_type", "own")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (source && stockQty < source.reserved_qty) {
      return {
        error: `Stock cannot be below the ${source.reserved_qty} reserved for open orders.`,
        success: null,
      };
    }

    const { data: updatedRows, error } = await supabase
      .from("products")
      .update(values)
      .eq("id", id)
      .eq("merchant_id", store.id)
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

    if (source) {
      const { error: stockError } = await supabase
        .from("inventory_sources")
        .update({
          stock_qty: stockQty,
          purchase_cost: purchaseCost,
          updated_at: new Date().toISOString(),
        })
        .eq("id", source.id);
      if (stockError) {
        return { error: friendlyDbError(stockError), success: null };
      }
    } else {
      const { error: stockError } = await supabase
        .from("inventory_sources")
        .insert({
          product_id: id,
          source_type: "own",
          purchase_cost: purchaseCost,
          stock_qty: stockQty,
          reserved_qty: 0,
        });
      if (stockError) {
        return { error: friendlyDbError(stockError), success: null };
      }
    }

    await syncProductStatusFromStock(supabase, id);
    revalidateMerchantCatalog(id);
    redirect(`/merchant/products/${id}?saved=1`);
  }

  const { data: created, error: createError } = await supabase
    .from("products")
    .insert(values)
    .select("id")
    .single();

  if (createError) {
    return { error: friendlyDbError(createError), success: null };
  }

  const { error: stockError } = await supabase
    .from("inventory_sources")
    .insert({
      product_id: created.id,
      source_type: "own",
      purchase_cost: purchaseCost,
      stock_qty: stockQty,
      reserved_qty: 0,
    });

  if (stockError) {
    await supabase.from("products").delete().eq("id", created.id);
    return { error: friendlyDbError(stockError), success: null };
  }

  await syncProductStatusFromStock(supabase, created.id);
  revalidateMerchantCatalog(created.id);
  redirect(`/merchant/products/${created.id}?saved=1`);
}

export async function archiveMerchantProduct(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireMerchant();
  const productId = readString(formData, "product_id");

  if (!isUuid(productId)) {
    return { error: "Invalid product.", success: null };
  }

  const { data: store } = await supabase
    .from("merchants")
    .select("id, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!store || store.is_suspended) {
    return {
      error: "Catalog changes are disabled for this store.",
      success: null,
    };
  }

  const { data: updated, error } = await supabase
    .from("products")
    .update({ status: "discontinued" })
    .eq("id", productId)
    .eq("merchant_id", store.id)
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  if (!updated || updated.length === 0) {
    return {
      error: "This product no longer exists in your catalog.",
      success: null,
    };
  }

  revalidateMerchantCatalog(productId);
  return {
    error: null,
    success: "Product archived. Existing orders keep their item history.",
  };
}
