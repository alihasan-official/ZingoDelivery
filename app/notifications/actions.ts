"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth/require-user";
import { isUuid, readString } from "@/lib/forms/parse";

export async function markNotificationRead(formData: FormData): Promise<void> {
  const { supabase, user } = await requireUser();
  const id = readString(formData, "notification_id");

  if (!isUuid(id)) {
    return;
  }

  await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("user_id", user.id);

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

export async function markAllNotificationsRead(): Promise<void> {
  const { supabase, user } = await requireUser();

  await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}
