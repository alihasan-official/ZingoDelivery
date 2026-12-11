"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth/require-admin";
import { readDecimal, readOptionalString, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";

const MAX_NAME = 120;
const MAX_PHONE = 30;
const MAX_AREA = 120;
const MAX_NOTES = 2000;

export async function saveSupplier(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();

  const id = readOptionalString(formData, "id");
  const name = readString(formData, "name");
  const phone = readOptionalString(formData, "phone");
  const area = readOptionalString(formData, "area");
  const notes = readOptionalString(formData, "notes");
  const lat = readDecimal(formData, "lat");
  const lng = readDecimal(formData, "lng");

  if (name.length < 2 || name.length > MAX_NAME) {
    return {
      error: `Supplier name must be 2–${MAX_NAME} characters.`,
      success: null,
    };
  }

  if (phone && phone.length > MAX_PHONE) {
    return { error: "Phone number is too long.", success: null };
  }

  if (area && area.length > MAX_AREA) {
    return { error: "Area description is too long.", success: null };
  }

  if (notes && notes.length > MAX_NOTES) {
    return { error: "Notes are too long.", success: null };
  }

  if ((lat === null) !== (lng === null)) {
    return {
      error: "Enter both latitude and longitude for this dokan, or leave both blank.",
      success: null,
    };
  }

  if (
    lat !== null &&
    (lat < -90 || lat > 90 || !Number.isFinite(lat))
  ) {
    return { error: "Latitude must be between -90 and 90.", success: null };
  }

  if (
    lng !== null &&
    (lng < -180 || lng > 180 || !Number.isFinite(lng))
  ) {
    return { error: "Longitude must be between -180 and 180.", success: null };
  }

  const values = { name, phone, area, notes, lat, lng };

  if (id) {
    const { error } = await supabase
      .from("suppliers")
      .update(values)
      .eq("id", id);

    if (error) {
      return { error: friendlyDbError(error), success: null };
    }

    revalidatePath("/admin/suppliers");
    revalidatePath("/admin/products", "layout");
    redirect("/admin/suppliers?saved=1");
  }

  const { error } = await supabase.from("suppliers").insert(values);

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  revalidatePath("/admin/suppliers");
  revalidatePath("/admin/products", "layout");
  redirect("/admin/suppliers?saved=1");
}

export async function toggleSupplier(formData: FormData): Promise<void> {
  const { supabase } = await requireAdmin();
  const id = readString(formData, "id");
  const nextActive = readString(formData, "next_active") === "true";

  if (!id) {
    throw new Error("Missing supplier id.");
  }

  const { error } = await supabase
    .from("suppliers")
    .update({ is_active: nextActive })
    .eq("id", id);

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  revalidatePath("/admin/suppliers");
  revalidatePath("/admin/products", "layout");
}
