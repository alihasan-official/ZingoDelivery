"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import type { UserRole } from "@/types/database";

const ROLES: readonly UserRole[] = [
  "customer",
  "rider",
  "merchant",
  "support",
  "admin",
];

function roleLabel(role: UserRole): string {
  switch (role) {
    case "customer":
      return "Customer";
    case "rider":
      return "Rider";
    case "merchant":
      return "Merchant";
    case "support":
      return "Support agent";
    case "admin":
      return "Admin";
  }
}

function roleErrorMessage(message: string | undefined): string {
  if (!message) return "The role could not be changed.";
  if (/your own role/i.test(message)) return "You cannot change your own role.";
  if (/at least one active admin/i.test(message)) {
    return "At least one active admin must remain.";
  }
  if (/active deliveries/i.test(message)) {
    return "Reassign or close this rider's active deliveries before changing the role.";
  }
  if (/admin access required/i.test(message)) {
    return "Admin access is required.";
  }
  if (/account not found/i.test(message)) {
    return "That account no longer exists.";
  }
  return message.length <= 180 ? message : "The role could not be changed.";
}

function revalidateStaff() {
  revalidatePath("/admin/staff");
  revalidatePath("/admin/riders");
  revalidatePath("/admin/merchants");
  revalidatePath("/admin/audit-logs");
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function assignStaffRole(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const userId = readString(formData, "user_id");
  const roleRaw = readString(formData, "role");

  if (!isUuid(userId)) {
    return { error: "Invalid account.", success: null };
  }
  if (!(ROLES as readonly string[]).includes(roleRaw)) {
    return { error: "Choose a valid role.", success: null };
  }
  const role = roleRaw as UserRole;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, phone, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (!profile) {
    return { error: "That account no longer exists.", success: null };
  }

  if (profile.role === role) {
    return { error: null, success: `Role is already ${roleLabel(role)}.` };
  }

  const { data, error } = await supabase.rpc("admin_set_user_role", {
    p_user_id: userId,
    p_role: role,
  });

  if (error) {
    return { error: roleErrorMessage(error.message), success: null };
  }

  const changed =
    typeof data === "object" &&
    data !== null &&
    "changed" in data &&
    (data as { changed?: boolean }).changed !== false;
  const name = profile.full_name?.trim() || profile.phone?.trim() || "Account";

  revalidateStaff();
  if (!changed) {
    return { error: null, success: `Role is already ${roleLabel(role)}.` };
  }

  const note =
    profile.role === "merchant" && role !== "merchant"
      ? " Their store is now inactive."
      : role === "merchant"
        ? " They can now set up a store in the merchant panel."
        : "";
  return {
    error: null,
    success: `${name} is now ${roleLabel(role)}.${note}`,
  };
}

export async function setStaffActive(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireAdmin();
  const userId = readString(formData, "user_id");
  const nextActive = readString(formData, "next_active") === "true";

  if (!isUuid(userId)) {
    return { error: "Invalid account.", success: null };
  }
  if (userId === user.id) {
    return { error: "You cannot suspend your own account.", success: null };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, phone, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    return { error: friendlyDbError(profileError), success: null };
  }
  if (!profile) {
    return { error: "That account no longer exists.", success: null };
  }
  if (profile.role !== "admin" && profile.role !== "support") {
    return {
      error:
        "Only admin and support staff accounts can be suspended here. Manage riders on the Riders page and stores on the Merchants page.",
      success: null,
    };
  }

  if (!nextActive && profile.role === "admin") {
    const { count, error: countError } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("is_active", true)
      .neq("id", userId);

    if (countError) {
      return { error: friendlyDbError(countError), success: null };
    }
    if ((count ?? 0) === 0) {
      return {
        error: "At least one active admin must remain.",
        success: null,
      };
    }
  }

  const { data: updated, error } = await supabase
    .from("profiles")
    .update({ is_active: nextActive })
    .eq("id", userId)
    .eq("role", profile.role)
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!updated || updated.length === 0) {
    return {
      error: "This account's role changed. Refresh and try again.",
      success: null,
    };
  }

  const name = profile.full_name?.trim() || profile.phone?.trim() || "Account";
  revalidateStaff();
  return {
    error: null,
    success: nextActive
      ? `${name} can now sign in to the ${profile.role === "admin" ? "admin" : "support"} panel.`
      : `${name} is suspended and cannot sign in.`,
  };
}
