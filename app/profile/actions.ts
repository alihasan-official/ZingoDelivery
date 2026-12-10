"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/require-user";
import { isUuid, readOptionalString, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import { normalizeBdPhone } from "@/lib/validation/phone";

export async function saveProfile(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireUser();

  const fullName = readString(formData, "full_name");
  if (fullName.length < 2 || fullName.length > 120) {
    return {
      error: "Full name must be 2–120 characters.",
      success: null,
    };
  }

  const phoneInput = readString(formData, "phone");
  let phone: string | null = null;
  if (phoneInput !== "") {
    phone = normalizeBdPhone(phoneInput);
    if (!phone) {
      return {
        error: "Enter a valid Bangladeshi mobile number (e.g. 01712345678).",
        success: null,
      };
    }
  }

  const address = readOptionalString(formData, "default_address");
  if (address && address.length > 500) {
    return { error: "Address is too long.", success: null };
  }

  const zoneId = readOptionalString(formData, "default_zone_id");
  if (zoneId && !isUuid(zoneId)) {
    return { error: "Choose a valid delivery zone.", success: null };
  }

  if (zoneId) {
    const { data: zone } = await supabase
      .from("zones")
      .select("id")
      .eq("id", zoneId)
      .eq("is_open", true)
      .maybeSingle();

    if (!zone) {
      return {
        error: "That zone is closed. Choose an open zone.",
        success: null,
      };
    }
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      phone,
      default_address: address,
      default_zone_id: zoneId,
    })
    .eq("id", user.id);

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  revalidatePath("/profile");
  revalidatePath("/checkout");
  redirect("/profile?saved=1");
}
