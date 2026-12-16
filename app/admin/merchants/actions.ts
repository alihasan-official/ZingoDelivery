"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid, readDecimal, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";

function revalidateMerchants() {
  revalidatePath("/admin/merchants");
  revalidatePath("/admin");
  revalidatePath("/merchant");
  revalidatePath("/");
  revalidatePath("/admin/audit-logs");
}

export async function setMerchantActive(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const merchantId = readString(formData, "merchant_id");
  const nextActive = readString(formData, "next_active") === "true";

  if (!isUuid(merchantId)) {
    return { error: "Invalid merchant.", success: null };
  }

  const { data: updated, error } = await supabase
    .from("merchants")
    .update({ is_active: nextActive })
    .eq("id", merchantId)
    .select("id, store_name");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!updated || updated.length === 0) {
    return { error: "Merchant not found.", success: null };
  }

  revalidateMerchants();
  return {
    error: null,
    success: nextActive
      ? `${updated[0].store_name} approved and live.`
      : `${updated[0].store_name} deactivated. Its products are hidden.`,
  };
}

export async function setMerchantSuspended(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const merchantId = readString(formData, "merchant_id");
  const nextSuspended = readString(formData, "next_suspended") === "true";

  if (!isUuid(merchantId)) {
    return { error: "Invalid merchant.", success: null };
  }

  const { data: updated, error } = await supabase
    .from("merchants")
    .update({ is_suspended: nextSuspended })
    .eq("id", merchantId)
    .select("id, store_name");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!updated || updated.length === 0) {
    return { error: "Merchant not found.", success: null };
  }

  revalidateMerchants();
  return {
    error: null,
    success: nextSuspended
      ? `${updated[0].store_name} suspended from accepting orders.`
      : `${updated[0].store_name} suspension lifted.`,
  };
}

export async function setMerchantCommission(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const merchantId = readString(formData, "merchant_id");
  const rate = readDecimal(formData, "commission_rate");

  if (!isUuid(merchantId)) {
    return { error: "Invalid merchant.", success: null };
  }
  if (rate === null || rate < 0 || rate > 100) {
    return { error: "Commission rate must be between 0 and 100%.", success: null };
  }

  const { data: updated, error } = await supabase
    .from("merchants")
    .update({ commission_rate: rate })
    .eq("id", merchantId)
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!updated || updated.length === 0) {
    return { error: "Merchant not found.", success: null };
  }

  revalidateMerchants();
  return { error: null, success: `Commission rate set to ${rate}%.` };
}
