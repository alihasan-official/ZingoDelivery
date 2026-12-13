"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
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

const MAX_COST = 1_000_000;
const MAX_QTY = 1_000_000;

function parseSourceType(value: string): "own" | "supplier" | null {
  if (value === "own" || value === "supplier") {
    return value;
  }

  return null;
}

export async function saveInventorySource(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();

  const id = readOptionalString(formData, "id");
  const productId = readString(formData, "product_id");

  if (!isUuid(productId)) {
    return { error: "Invalid product.", success: null };
  }

  if (id && !isUuid(id)) {
    return { error: "Invalid inventory source.", success: null };
  }

  const sourceType = parseSourceType(readString(formData, "source_type"));
  if (!sourceType) {
    return { error: "Choose own warehouse or supplier.", success: null };
  }

  const supplierId = readOptionalString(formData, "supplier_id");
  if (sourceType === "supplier" && !supplierId) {
    return { error: "Choose a supplier for this source.", success: null };
  }

  if (supplierId && !isUuid(supplierId)) {
    return { error: "Invalid supplier.", success: null };
  }

  const purchaseCost = readDecimal(formData, "purchase_cost");
  if (
    purchaseCost === null ||
    purchaseCost < 0 ||
    purchaseCost > MAX_COST
  ) {
    return {
      error: "Purchase cost must be a valid amount in BDT.",
      success: null,
    };
  }

  const stockQty = readInteger(formData, "stock_qty");
  if (stockQty === null || stockQty < 0 || stockQty > MAX_QTY) {
    return {
      error: "Stock quantity must be a whole number of 0 or more.",
      success: null,
    };
  }

  const reservedQty = readInteger(formData, "reserved_qty");
  if (reservedQty === null || reservedQty < 0 || reservedQty > MAX_QTY) {
    return {
      error: "Reserved quantity must be a whole number of 0 or more.",
      success: null,
    };
  }

  // Reserved stock belongs to live orders: an update may never shrink it
  // below what is currently reserved, and a new source starts at zero.
  let effectiveReservedQty = reservedQty;
  if (id) {
    const { data: current } = await supabase
      .from("inventory_sources")
      .select("reserved_qty")
      .eq("id", id)
      .maybeSingle();
    if (current) {
      effectiveReservedQty = Math.max(reservedQty, current.reserved_qty);
    }
  } else {
    effectiveReservedQty = 0;
  }

  if (effectiveReservedQty > stockQty) {
    return {
      error:
        "Stock quantity cannot be below the quantity reserved by live orders.",
      success: null,
    };
  }

  const values = {
    product_id: productId,
    source_type: sourceType,
    supplier_id: sourceType === "supplier" ? supplierId : null,
    purchase_cost: purchaseCost,
    stock_qty: stockQty,
    reserved_qty: effectiveReservedQty,
  };

  if (id) {
    const { data: updatedRows, error } = await supabase
      .from("inventory_sources")
      .update(values)
      .eq("id", id)
      .eq("product_id", productId)
      .select("id");

    if (error) {
      return { error: friendlyDbError(error), success: null };
    }

    if (!updatedRows || updatedRows.length === 0) {
      return {
        error: "This inventory source no longer exists. Refresh to retry.",
        success: null,
      };
    }

    await syncProductStatusFromStock(supabase, productId);

    revalidatePath(`/admin/products/${productId}`);
    revalidatePath("/admin/products");
    revalidatePath("/admin");
    revalidatePath("/");
    return { error: null, success: "Inventory source updated." };
  }

  const { error } = await supabase.from("inventory_sources").insert(values);

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  await syncProductStatusFromStock(supabase, productId);

  revalidatePath(`/admin/products/${productId}`);
  revalidatePath("/admin/products");
  revalidatePath("/admin");
  revalidatePath("/");
  return { error: null, success: "Inventory source added." };
}

export async function deleteInventorySource(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const id = readString(formData, "id");
  const productId = readString(formData, "product_id");

  if (!isUuid(id) || !isUuid(productId)) {
    return { error: "Invalid inventory source.", success: null };
  }

  const { data: deletedRows, error } = await supabase
    .from("inventory_sources")
    .delete()
    .eq("id", id)
    .eq("product_id", productId)
    .select("id");

  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "This source is linked to past orders and cannot be deleted. Set its stock to 0 instead.",
        success: null,
      };
    }

    return { error: friendlyDbError(error), success: null };
  }

  if (!deletedRows || deletedRows.length === 0) {
    return {
      error: "This inventory source no longer exists. Refresh to retry.",
      success: null,
    };
  }

  await syncProductStatusFromStock(supabase, productId);

  revalidatePath(`/admin/products/${productId}`);
  revalidatePath("/admin/products");
  revalidatePath("/admin");
  revalidatePath("/");
  return { error: null, success: "Inventory source deleted." };
}
