"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth/require-admin";
import { readOptionalString, readString } from "@/lib/forms/parse";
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
  const latRaw = readOptionalString(formData, "lat");
  const lngRaw = readOptionalString(formData, "lng");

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

  let lat: number | null = null;
  let lng: number | null = null;

  if (latRaw !== null || lngRaw !== null) {
    const parsedLat = latRaw === null ? Number.NaN : Number(latRaw);
    const parsedLng = lngRaw === null ? Number.NaN : Number(lngRaw);

    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      Math.abs(parsedLat) > 90 ||
      Math.abs(parsedLng) > 180
    ) {
      return {
        error: "Pin a valid location on the map, or clear the pin.",
        success: null,
      };
    }

    lat = parsedLat;
    lng = parsedLng;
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

  const { data: updatedRows, error } = await supabase
    .from("suppliers")
    .update({ is_active: nextActive })
    .eq("id", id)
    .select("id");

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  if (!updatedRows || updatedRows.length === 0) {
    throw new Error("This supplier no longer exists. Refresh the page.");
  }

  revalidatePath("/admin/suppliers");
  revalidatePath("/admin/products", "layout");
}
