"use server";

import { revalidatePath } from "next/cache";

import { requireMerchant } from "@/lib/auth/require-merchant";
import {
  readInteger,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import type { Json } from "@/types/database";

function storeError(message: string | undefined): string {
  if (!message) return "Store profile could not be saved. Try again.";
  if (/suspended/i.test(message)) {
    return "Your store is suspended. Contact the Zingo admin team.";
  }
  if (/store name/i.test(message)) {
    return "Store name must be 2–120 characters.";
  }
  if (/preparation time/i.test(message)) {
    return "Preparation time must be between 0 and 240 minutes.";
  }
  if (/opening hours/i.test(message)) {
    return "Opening hours format is invalid.";
  }
  return message.length <= 180 ? message : "Store profile could not be saved.";
}

export async function saveMerchantStore(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireMerchant();
  const storeName = readString(formData, "store_name");
  const description = readOptionalString(formData, "description");
  const phone = readOptionalString(formData, "phone");
  const address = readOptionalString(formData, "address");
  const area = readOptionalString(formData, "area");
  const logoUrl = readOptionalString(formData, "logo_url");
  const coverUrl = readOptionalString(formData, "cover_url");
  const prepMinutes = readInteger(formData, "prep_time_minutes");
  const openTime = readOptionalString(formData, "open_time");
  const closeTime = readOptionalString(formData, "close_time");
  const days = readOptionalString(formData, "open_days");

  if (storeName.length < 2 || storeName.length > 120) {
    return { error: "Store name must be 2–120 characters.", success: null };
  }
  if (prepMinutes === null || prepMinutes < 0 || prepMinutes > 240) {
    return {
      error: "Preparation time must be between 0 and 240 minutes.",
      success: null,
    };
  }
  if (description && description.length > 1200) {
    return { error: "Description must be 1200 characters or fewer.", success: null };
  }
  if (phone && phone.length > 30) {
    return { error: "Phone number is too long.", success: null };
  }
  if (address && address.length > 300) {
    return { error: "Address must be 300 characters or fewer.", success: null };
  }
  if (area && area.length > 120) {
    return { error: "Area must be 120 characters or fewer.", success: null };
  }
  for (const [label, url] of [
    ["Logo", logoUrl],
    ["Cover", coverUrl],
  ] as const) {
    if (url && !/^https?:\/\//i.test(url)) {
      return { error: `${label} URL must start with http or https.`, success: null };
    }
  }
  if (openTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(openTime)) {
    return { error: "Choose a valid opening time.", success: null };
  }
  if (closeTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(closeTime)) {
    return { error: "Choose a valid closing time.", success: null };
  }
  if (days && days.length > 120) {
    return { error: "Opening days text is too long.", success: null };
  }

  const openingHours: Json = {
    open: openTime ?? null,
    close: closeTime ?? null,
    days: days ?? null,
  };

  const { error } = await supabase.rpc("merchant_update_store", {
    p_store_name: storeName,
    p_description: description,
    p_phone: phone,
    p_address: address,
    p_area: area,
    p_logo_url: logoUrl,
    p_cover_url: coverUrl,
    p_opening_hours: openingHours,
    p_prep_time_minutes: prepMinutes,
  });

  if (error) {
    return { error: storeError(error.message), success: null };
  }

  revalidatePath("/merchant");
  revalidatePath("/merchant/store");
  revalidatePath("/");
  revalidatePath("/admin/merchants");
  return { error: null, success: "Store profile saved." };
}
