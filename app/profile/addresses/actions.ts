"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth/require-user";
import {
  isUuid,
  readDecimal,
  readOptionalString,
  readString,
} from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import { normalizeBdPhone } from "@/lib/validation/phone";
import type { AddressLabel, UserAddressInsert } from "@/types/database";

const LABELS: AddressLabel[] = ["Home", "Work", "Other"];

type ParsedAddress =
  | { ok: true; data: Omit<UserAddressInsert, "user_id"> }
  | { ok: false; error: string };

function parseAddressForm(formData: FormData): ParsedAddress {
  const labelRaw = readString(formData, "label");
  const label = (LABELS as string[]).includes(labelRaw)
    ? (labelRaw as AddressLabel)
    : "Home";

  const recipientName = readString(formData, "recipient_name");
  if (recipientName.length < 2 || recipientName.length > 120) {
    return { ok: false, error: "Recipient name must be 2–120 characters." };
  }

  const phoneInput = readString(formData, "phone");
  const phone = normalizeBdPhone(phoneInput);
  if (!phone) {
    return {
      ok: false,
      error: "Enter a valid Bangladeshi mobile number (e.g. 01712345678).",
    };
  }

  const addressText = readString(formData, "address_text");
  if (addressText.length < 5 || addressText.length > 500) {
    return { ok: false, error: "Address must be 5–500 characters." };
  }

  const zoneId = readOptionalString(formData, "zone_id");
  if (zoneId && !isUuid(zoneId)) {
    return { ok: false, error: "Choose a valid delivery zone." };
  }

  const deliveryNote = readOptionalString(formData, "delivery_note");
  if (deliveryNote && deliveryNote.length > 300) {
    return { ok: false, error: "Delivery note is too long." };
  }

  const lat = readDecimal(formData, "lat");
  const lng = readDecimal(formData, "lng");

  if ((lat === null) !== (lng === null)) {
    return {
      ok: false,
      error: "Location pin is incomplete. Capture it again or clear it.",
    };
  }

  if (lat !== null && lng !== null) {
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return { ok: false, error: "Location pin is out of range." };
    }
  }

  return {
    ok: true,
    data: {
      label,
      recipient_name: recipientName,
      phone,
      address_text: addressText,
      zone_id: zoneId,
      lat,
      lng,
      delivery_note: deliveryNote,
      is_default: formData.get("is_default") === "on",
    },
  };
}

function revalidateAddresses() {
  revalidatePath("/profile/addresses");
  revalidatePath("/profile");
  revalidatePath("/checkout");
}

async function clearOtherDefaults(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  userId: string,
  exceptId?: string,
): Promise<string | null> {
  let query = supabase
    .from("user_addresses")
    .update({ is_default: false })
    .eq("user_id", userId)
    .eq("is_default", true);

  if (exceptId) {
    query = query.neq("id", exceptId);
  }

  const { error } = await query;
  return error ? friendlyDbError(error) : null;
}

export async function createAddress(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireUser();
  const parsed = parseAddressForm(formData);

  if (!parsed.ok) {
    return { error: parsed.error, success: null };
  }

  if (parsed.data.is_default) {
    const clearError = await clearOtherDefaults(supabase, user.id);
    if (clearError) {
      return { error: clearError, success: null };
    }
  }

  const { data: inserted, error } = await supabase
    .from("user_addresses")
    .insert({
      ...parsed.data,
      user_id: user.id,
    })
    .select("id")
    .single();

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  // Second clear after the insert closes the race where two saves run at
  // once (the user_addresses_one_default unique index also guards this).
  if (parsed.data.is_default) {
    const clearError = await clearOtherDefaults(supabase, user.id, inserted.id);
    if (clearError) {
      return {
        error:
          "Address saved, but it could not be marked as the default. Try setting the default again.",
        success: null,
      };
    }
  }

  revalidateAddresses();
  return { error: null, success: "Address saved." };
}

export async function updateAddress(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireUser();
  const id = readString(formData, "address_id");

  if (!isUuid(id)) {
    return { error: "Invalid address.", success: null };
  }

  const parsed = parseAddressForm(formData);

  if (!parsed.ok) {
    return { error: parsed.error, success: null };
  }

  if (parsed.data.is_default) {
    const clearError = await clearOtherDefaults(supabase, user.id, id);
    if (clearError) {
      return { error: clearError, success: null };
    }
  }

  const { data: updatedRows, error } = await supabase
    .from("user_addresses")
    .update(parsed.data)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  if (!updatedRows || updatedRows.length === 0) {
    return {
      error: "This address no longer exists. Refresh the page.",
      success: null,
    };
  }

  if (parsed.data.is_default) {
    const clearError = await clearOtherDefaults(supabase, user.id, id);
    if (clearError) {
      return {
        error:
          "Address updated, but the default could not be fully applied. Refresh and try again.",
        success: null,
      };
    }
  }

  revalidateAddresses();
  return { error: null, success: "Address updated." };
}

export async function deleteAddress(formData: FormData): Promise<void> {
  const { supabase, user } = await requireUser();
  const id = readString(formData, "address_id");

  if (!isUuid(id)) {
    return;
  }

  const { error } = await supabase
    .from("user_addresses")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  revalidateAddresses();
}

export async function setDefaultAddress(formData: FormData): Promise<void> {
  const { supabase, user } = await requireUser();
  const id = readString(formData, "address_id");

  if (!isUuid(id)) {
    return;
  }

  const clearError = await clearOtherDefaults(supabase, user.id, id);
  if (clearError) {
    throw new Error(clearError);
  }

  const { data: updatedRows, error } = await supabase
    .from("user_addresses")
    .update({ is_default: true })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  if (!updatedRows || updatedRows.length === 0) {
    throw new Error("This address no longer exists. Refresh the page.");
  }

  revalidateAddresses();
}
