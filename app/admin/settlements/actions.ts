"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/require-admin";
import { isUuid, readString } from "@/lib/forms/parse";
import type { FormState } from "@/lib/forms/types";
import { friendlyDbError } from "@/lib/supabase/errors";

function parseDateOnly(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return value;
}

function dhakaStartIso(value: string): string {
  return new Date(`${value}T00:00:00+06:00`).toISOString();
}

function revalidateSettlements() {
  revalidatePath("/admin/settlements");
  revalidatePath("/admin");
  revalidatePath("/admin/audit-logs");
  revalidatePath("/merchant/earnings");
  revalidatePath("/merchant");
}

export async function createMerchantSettlement(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireAdmin();
  const merchantId = readString(formData, "merchant_id");
  const periodStart = parseDateOnly(readString(formData, "period_start"));
  const periodEnd = parseDateOnly(readString(formData, "period_end"));

  if (!isUuid(merchantId)) {
    return { error: "Choose a merchant store.", success: null };
  }
  if (!periodStart || !periodEnd) {
    return { error: "Choose a valid start and end date.", success: null };
  }
  if (periodEnd < periodStart) {
    return { error: "End date must be on or after the start date.", success: null };
  }

  const { data: merchant, error: merchantError } = await supabase
    .from("merchants")
    .select("id, store_name, commission_rate, is_suspended")
    .eq("id", merchantId)
    .maybeSingle();

  if (merchantError) {
    return { error: friendlyDbError(merchantError), success: null };
  }
  if (!merchant) {
    return { error: "Merchant store not found.", success: null };
  }
  if (merchant.is_suspended) {
    return {
      error: "This store is suspended. Lift the suspension before settling payouts.",
      success: null,
    };
  }

  const { data: overlapping, error: overlapError } = await supabase
    .from("merchant_settlements")
    .select("id")
    .eq("merchant_id", merchantId)
    .lte("period_start", periodEnd)
    .gte("period_end", periodStart)
    .limit(1);

  if (overlapError) {
    return { error: friendlyDbError(overlapError), success: null };
  }
  if ((overlapping ?? []).length > 0) {
    return {
      error: "A settlement batch already overlaps this period. Choose a different date range.",
      success: null,
    };
  }

  const startIso = dhakaStartIso(periodStart);
  const endExclusiveIso = new Date(
    new Date(`${periodEnd}T00:00:00+06:00`).getTime() + 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data: orders, error: ordersError } = await supabase
    .from("orders")
    .select("subtotal, discount_amount")
    .eq("merchant_id", merchantId)
    .eq("status", "delivered")
    .gte("delivered_at", startIso)
    .lt("delivered_at", endExclusiveIso);

  if (ordersError) {
    return { error: friendlyDbError(ordersError), success: null };
  }

  const grossCents = (orders ?? []).reduce(
    (sum, order) =>
      sum +
      Math.round(Number(order.subtotal) * 100) -
      Math.round(Number(order.discount_amount) * 100),
    0,
  );

  if (grossCents <= 0) {
    return {
      error: "No delivered merchant orders were found in that period.",
      success: null,
    };
  }

  const commissionCents = Math.round(
    (grossCents * Number(merchant.commission_rate)) / 100,
  );
  const netCents = grossCents - commissionCents;

  const { error: insertError } = await supabase
    .from("merchant_settlements")
    .insert({
      merchant_id: merchantId,
      period_start: periodStart,
      period_end: periodEnd,
      gross_amount: grossCents / 100,
      commission_amount: commissionCents / 100,
      net_amount: netCents / 100,
      status: "pending",
      note: `${orders?.length ?? 0} delivered order${(orders?.length ?? 0) === 1 ? "" : "s"} · ${Number(merchant.commission_rate)}% commission`,
      created_by: user.id,
    });

  if (insertError) {
    return { error: friendlyDbError(insertError), success: null };
  }

  revalidateSettlements();
  return {
    error: null,
    success: `Settlement batch created for ${merchant.store_name}.`,
  };
}

export async function approveMerchantSettlement(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase, user } = await requireAdmin();
  const settlementId = readString(formData, "settlement_id");

  if (!isUuid(settlementId)) {
    return { error: "Invalid settlement batch.", success: null };
  }

  const { data: updated, error } = await supabase
    .from("merchant_settlements")
    .update({
      status: "approved",
      approved_by: user.id,
      approved_at: new Date().toISOString(),
    })
    .eq("id", settlementId)
    .eq("status", "pending")
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!updated || updated.length === 0) {
    return {
      error: "This batch was already approved or could not be found. Refresh to retry.",
      success: null,
    };
  }

  revalidateSettlements();
  return { error: null, success: "Settlement approved for payout." };
}

export async function payMerchantSettlement(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireAdmin();
  const settlementId = readString(formData, "settlement_id");

  if (!isUuid(settlementId)) {
    return { error: "Invalid settlement batch.", success: null };
  }

  const { data: updated, error } = await supabase
    .from("merchant_settlements")
    .update({
      status: "paid",
      paid_at: new Date().toISOString(),
    })
    .eq("id", settlementId)
    .eq("status", "approved")
    .select("id");

  if (error) {
    return { error: friendlyDbError(error), success: null };
  }
  if (!updated || updated.length === 0) {
    return {
      error: "Approve this settlement before marking it paid.",
      success: null,
    };
  }

  revalidateSettlements();
  return { error: null, success: "Settlement marked as paid to the merchant." };
}
