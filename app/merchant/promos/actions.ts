"use server";

import { revalidatePath } from "next/cache";

import { requireMerchant } from "@/lib/auth/require-merchant";
import {
  isUuid,
  readDecimal,
  readInteger,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import type { PromoDiscountType } from "@/types/database";

function parseDhakaDateTime(value: string | null): string | null | "invalid" {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}:00+06:00`);
    return Number.isNaN(parsed.getTime()) ? "invalid" : parsed.toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}+06:00`);
    return Number.isNaN(parsed.getTime()) ? "invalid" : parsed.toISOString();
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? "invalid" : parsed.toISOString();
}

function revalidatePromos() {
  revalidatePath("/merchant/promos");
  revalidatePath("/merchant");
  revalidatePath("/admin/promos");
}

export async function saveMerchantPromo(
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
    return { error: "Set up your store profile first.", success: null };
  }
  if (store.is_suspended) {
    return { error: "Your store is suspended. Promo changes are disabled.", success: null };
  }

  const id = readOptionalString(formData, "id");
  if (id && !isUuid(id)) {
    return { error: "Invalid promo.", success: null };
  }

  const code = readString(formData, "code").toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) {
    return {
      error: "Promo code must be 3–32 letters or numbers (no spaces).",
      success: null,
    };
  }

  const description = readOptionalString(formData, "description");
  if (description && description.length > 200) {
    return { error: "Description must be 200 characters or fewer.", success: null };
  }

  const discountType = readString(formData, "discount_type");
  if (discountType !== "percent" && discountType !== "fixed") {
    return { error: "Choose percent or fixed discount.", success: null };
  }
  const type: PromoDiscountType = discountType;

  const discountValue = readDecimal(formData, "discount_value");
  if (discountValue === null || discountValue <= 0 || discountValue > 1_000_000) {
    return { error: "Enter a discount value greater than 0.", success: null };
  }
  if (type === "percent" && discountValue > 100) {
    return { error: "Percent discount cannot exceed 100%.", success: null };
  }

  const minOrder = readDecimal(formData, "min_order_amount") ?? 0;
  if (minOrder < 0 || minOrder > 1_000_000) {
    return { error: "Minimum order must be 0 or more.", success: null };
  }

  const maxDiscount = readDecimal(formData, "max_discount");
  if (maxDiscount !== null && (maxDiscount <= 0 || maxDiscount > 1_000_000)) {
    return { error: "Maximum discount must be greater than 0.", success: null };
  }

  const usageLimit = readInteger(formData, "usage_limit");
  if (usageLimit !== null && (usageLimit <= 0 || usageLimit > 1_000_000)) {
    return { error: "Usage limit must be a positive whole number.", success: null };
  }

  const startsAt = parseDhakaDateTime(readOptionalString(formData, "starts_at"));
  const endsAt = parseDhakaDateTime(readOptionalString(formData, "ends_at"));
  if (startsAt === "invalid" || endsAt === "invalid") {
    return { error: "Choose valid start and end times.", success: null };
  }
  if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
    return { error: "End time must be after the start time.", success: null };
  }

  const values = {
    code,
    description,
    discount_type: type,
    discount_value: discountValue,
    min_order_amount: minOrder,
    max_discount: maxDiscount,
    is_active: true,
    starts_at: startsAt,
    ends_at: endsAt,
    usage_limit: usageLimit,
  };

  if (id) {
    const { data: updated, error } = await supabase
      .from("promos")
      .update(values)
      .eq("id", id)
      .eq("merchant_id", store.id)
      .eq("created_by", user.id)
      .select("id");
    if (error) {
      return { error: friendlyDbError(error), success: null };
    }
    if (!updated || updated.length === 0) {
      return { error: "Promo not found or cannot be edited.", success: null };
    }
  } else {
    const { error } = await supabase.from("promos").insert({
      ...values,
      merchant_id: store.id,
      created_by: user.id,
    });
    if (error) {
      if (error.code === "23505") {
        return { error: "That promo code already exists. Choose another.", success: null };
      }
      return { error: friendlyDbError(error), success: null };
    }
  }

  revalidatePromos();
  return { error: null, success: id ? "Promo updated." : "Promo created." };
}

export async function toggleMerchantPromo(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireMerchant();
  const promoId = readString(formData, "promo_id");
  const nextActive = readString(formData, "next_active") === "true";

  if (!isUuid(promoId)) {
    return { error: "Invalid promo.", success: null };
  }

  const { data: store } = await supabase
    .from("merchants")
    .select("id, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!store || store.is_suspended) {
    return { error: "Promo changes are disabled for this store.", success: null };
  }

  const { data: updated, error } = await supabase
    .from("promos")
    .update({ is_active: nextActive })
    .eq("id", promoId)
    .eq("merchant_id", store.id)
    .eq("created_by", user.id)
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!updated || updated.length === 0) {
    return { error: "Promo not found or cannot be changed.", success: null };
  }

  revalidatePromos();
  return { error: null, success: nextActive ? "Promo activated." : "Promo paused." };
}

export async function deleteMerchantPromo(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireMerchant();
  const promoId = readString(formData, "promo_id");

  if (!isUuid(promoId)) {
    return { error: "Invalid promo.", success: null };
  }

  const { data: store } = await supabase
    .from("merchants")
    .select("id, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!store || store.is_suspended) {
    return { error: "Promo changes are disabled for this store.", success: null };
  }

  const { data: deleted, error } = await supabase
    .from("promos")
    .delete()
    .eq("id", promoId)
    .eq("merchant_id", store.id)
    .eq("created_by", user.id)
    .select("id");

  if (error) {
    if (error.code === "23503") {
      return {
        error: "This promo has redemptions and cannot be deleted. Pause it instead.",
        success: null,
      };
    }
    return { error: friendlyDbError(error), success: null };
  }
  if (!deleted || deleted.length === 0) {
    return { error: "Promo not found or cannot be deleted.", success: null };
  }

  revalidatePromos();
  return { error: null, success: "Promo deleted." };
}
