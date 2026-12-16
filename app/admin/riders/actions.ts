"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import type { UserRole } from "@/types/database";

const ACTIVE_ORDER_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
] as const;

function done(message: string): FormState {
  revalidatePath("/admin/riders");
  revalidatePath("/admin/cod");
  return { error: null, success: message };
}

async function activeDeliveryCount(
  supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"],
  riderId: string,
): Promise<number | null> {
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("rider_id", riderId)
    .in("status", [...ACTIVE_ORDER_STATUSES]);

  return error ? null : (count ?? 0);
}

export async function setUserRole(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireAdmin();
  const userId = readString(formData, "user_id");
  const nextRole = readString(formData, "role");

  if (!isUuid(userId)) {
    return { error: "Invalid account.", success: null };
  }

  if (userId === user.id) {
    return { error: "You cannot change your own admin role.", success: null };
  }

  if (nextRole !== "rider" && nextRole !== "customer") {
    return { error: "Choose a valid role.", success: null };
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, role, is_active, full_name, phone")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  if (!profile) {
    return { error: "That account no longer exists.", success: null };
  }

  if (profile.role === nextRole) {
    return { error: null, success: "Role is already up to date." };
  }

  const role: UserRole = nextRole;
  const { data, error: roleError } = await supabase.rpc("admin_set_user_role", {
    p_user_id: userId,
    p_role: role,
  });

  if (roleError) {
    const message = roleError.message ?? "";
    if (/your own role/i.test(message)) {
      return { error: "You cannot change your own role.", success: null };
    }
    if (/active deliveries/i.test(message)) {
      return {
        error:
          "Reassign or close this rider's active deliveries before changing the role.",
        success: null,
      };
    }
    if (/at least one active admin/i.test(message)) {
      return { error: "At least one active admin must remain.", success: null };
    }
    if (/account not found/i.test(message)) {
      return { error: "That account no longer exists.", success: null };
    }
    return {
      error:
        message.length > 0 && message.length <= 180
          ? message
          : "The role could not be changed. Try again.",
      success: null,
    };
  }

  const changed =
    typeof data === "object" &&
    data !== null &&
    "changed" in data &&
    (data as { changed?: boolean }).changed !== false;
  const name =
    profile.full_name?.trim() || profile.phone?.trim() || "The account";

  if (!changed) {
    return { error: null, success: "Role is already up to date." };
  }

  const suffix = profile.is_active
    ? ""
    : " The account is still suspended; reactivate it separately.";

  return done(
    role === "rider"
      ? `${name} can now sign in to the rider console.${suffix}`
      : `${name} is now a customer.${suffix}`,
  );
}

export async function setRiderActive(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const userId = readString(formData, "user_id");
  const nextActive = readString(formData, "next_active") === "true";

  if (!isUuid(userId)) {
    return { error: "Invalid account.", success: null };
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, role, is_active, full_name, phone")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }

  if (!profile) {
    return { error: "That account no longer exists.", success: null };
  }

  if (profile.role !== "rider") {
    return {
      error: "Only rider accounts can be enabled or suspended.",
      success: null,
    };
  }

  if (!nextActive) {
    const active = await activeDeliveryCount(supabase, userId);

    if (active === null) {
      return {
        error: "Could not check this rider's active deliveries. Try again.",
        success: null,
      };
    }

    if (active > 0) {
      return {
        error: `This rider still has ${active} active deliver${active === 1 ? "y" : "ies"}. Close them first.`,
        success: null,
      };
    }
  }

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ is_active: nextActive })
    .eq("id", userId);

  if (updateError) {
    return { error: friendlyDbError(updateError), success: null };
  }

  const name =
    profile.full_name?.trim() || profile.phone?.trim() || "The rider";

  return done(
    nextActive
      ? `${name} can accept deliveries again.`
      : `${name} is suspended and cannot access the rider console.`,
  );
}

export async function resolveIssueReport(formData: FormData): Promise<void> {
  const { supabase } = await requireAdmin();
  const reportId = readString(formData, "report_id");

  if (!isUuid(reportId)) {
    return;
  }

  const { error } = await supabase
    .from("rider_issue_reports")
    .update({ status: "resolved" })
    .eq("id", reportId);

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  revalidatePath("/admin/riders");
  revalidatePath("/admin/orders");
}
