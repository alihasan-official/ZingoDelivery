"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid, readDecimal, readOptionalString, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";

const MAX_FEE = 1_000_000;

function readFee(
  formData: FormData,
  key: string,
): { ok: true; value: number } | { ok: false } {
  const value = readDecimal(formData, key);
  if (value === null || value < 0 || value > MAX_FEE) {
    return { ok: false };
  }

  return { ok: true, value };
}

export async function saveZone(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const id = readString(formData, "id");

  if (!isUuid(id)) {
    return { error: "Invalid zone.", success: null };
  }

  const baseFee = readFee(formData, "base_fee");
  if (!baseFee.ok) {
    return { error: "Base fee must be a valid amount.", success: null };
  }

  const perKmRate = readFee(formData, "per_km_rate");
  if (!perKmRate.ok) {
    return { error: "Per-km rate must be a valid amount.", success: null };
  }

  const minOrder = readFee(formData, "min_order_amount");
  if (!minOrder.ok) {
    return { error: "Minimum order must be a valid amount.", success: null };
  }

  const freeRaw = readString(formData, "free_delivery_min");
  let freeDeliveryMin: number | null = null;
  if (freeRaw !== "") {
    const parsed = readFee(formData, "free_delivery_min");
    if (!parsed.ok) {
      return {
        error: "Free delivery minimum must be empty or a valid amount.",
        success: null,
      };
    }

    freeDeliveryMin = parsed.value;
  }

  const hubLat = readDecimal(formData, "hub_lat");
  if (hubLat === null || hubLat < -90 || hubLat > 90) {
    return { error: "Hub latitude must be between -90 and 90.", success: null };
  }

  const hubLng = readDecimal(formData, "hub_lng");
  if (hubLng === null || hubLng < -180 || hubLng > 180) {
    return { error: "Hub longitude must be between -180 and 180.", success: null };
  }

  const areas = readOptionalString(formData, "areas_description");
  if (areas && areas.length > 2000) {
    return { error: "Areas description is too long.", success: null };
  }

  const { error } = await supabase
    .from("zones")
    .update({
      base_fee: baseFee.value,
      per_km_rate: perKmRate.value,
      min_order_amount: minOrder.value,
      free_delivery_min: freeDeliveryMin,
      hub_lat: hubLat,
      hub_lng: hubLng,
      areas_description: areas,
    })
    .eq("id", id);

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  revalidatePath("/admin/zones");
  revalidatePath("/");
  return { error: null, success: "Zone updated." };
}

export async function toggleZone(formData: FormData): Promise<void> {
  const { supabase } = await requireAdmin();
  const id = readString(formData, "id");
  const nextOpen = readString(formData, "next_open") === "true";

  if (!isUuid(id)) {
    throw new Error("Invalid zone.");
  }

  const { data: updatedRows, error } = await supabase
    .from("zones")
    .update({ is_open: nextOpen })
    .eq("id", id)
    .select("id");

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  if (!updatedRows || updatedRows.length === 0) {
    throw new Error("This zone no longer exists. Refresh the page.");
  }

  revalidatePath("/admin/zones");
  revalidatePath("/");
}
