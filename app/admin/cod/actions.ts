"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid, readDecimal, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";
import type { Json } from "@/types/database";

function readLedgerStatus(result: Json): string | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return null;
  }

  const value = result.status;
  return typeof value === "string" ? value : null;
}

function reconcileErrorMessage(message: string | undefined): string {
  if (!message) {
    return "The deposit could not be recorded. Please try again.";
  }

  if (/already reconciled/i.test(message)) {
    return "This COD entry is already reconciled. Refresh the page.";
  }

  if (/between/i.test(message)) {
    return "The deposit must be between ৳0 and the outstanding cash amount.";
  }

  if (/not found/i.test(message)) {
    return "That COD entry no longer exists. Refresh the page.";
  }

  if (/admin access required/i.test(message)) {
    return "Your admin session expired. Log in again.";
  }

  return message.length <= 180
    ? message
    : "The deposit could not be recorded. Please try again.";
}

export async function reconcileCod(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const ledgerId = readString(formData, "ledger_id");
  const amount = readDecimal(formData, "deposited_amount");

  if (!isUuid(ledgerId)) {
    return { error: "Invalid COD entry.", success: null };
  }

  if (amount === null || amount <= 0 || amount > 10_000_000) {
    return {
      error: "Enter a deposit amount greater than ৳0.",
      success: null,
    };
  }

  const { data, error } = await supabase.rpc("reconcile_cod_payment", {
    p_ledger_id: ledgerId,
    p_deposited_amount: amount,
  });

  if (error) {
    return { error: reconcileErrorMessage(error.message), success: null };
  }

  const status = readLedgerStatus(data);

  revalidatePath("/admin/cod");
  revalidatePath("/admin/riders");
  revalidatePath("/admin/orders");
  revalidatePath("/admin");

  return {
    error: null,
    success:
      status === "reconciled"
        ? "Deposit recorded. This COD entry is fully reconciled."
        : "Partial deposit recorded. The balance stays open.",
  };
}

export async function reviewDepositRequest(formData: FormData): Promise<void> {
  const { supabase, user } = await requireAdmin();
  const requestId = readString(formData, "request_id");
  const decision = readString(formData, "decision");

  if (!isUuid(requestId) || (decision !== "approved" && decision !== "rejected")) {
    return;
  }

  const { data: updatedRows, error } = await supabase
    .from("cod_deposit_requests")
    .update({ status: decision, reviewed_by: user.id })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id");

  if (error) {
    throw new Error(friendlyDbError(error));
  }

  if (!updatedRows || updatedRows.length === 0) {
    throw new Error(
      "This deposit request has already been reviewed. Refresh the page.",
    );
  }

  revalidatePath("/admin/cod");
  revalidatePath("/rider/earnings");
}
