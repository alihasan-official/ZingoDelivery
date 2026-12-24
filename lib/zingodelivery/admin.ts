import type { SupabaseClient } from "@supabase/supabase-js";

import {
  DH_ORDER_STATUS_LABELS,
  isDhOrderStatus,
} from "@zingodelivery/domain";

import type { Database } from "@/types/database";

export type DhAdminOrderRow = {
  id: string;
  orderCode: string;
  status: string;
  statusLabel: string;
  pickupAddressText: string;
  dropoffAddressText: string;
  deliveryFee: number;
  codAmount: number;
  totalCollectable: number;
  createdAt: string;
};

type DhQueryResult = {
  data: unknown[] | null;
  error: { message: string } | null;
};

type DhOrdersQuery = {
  select(columns: string): DhOrdersQuery;
  order(
    column: string,
    options: { ascending: boolean },
  ): DhOrdersQuery;
  limit(count: number): Promise<DhQueryResult>;
};

type DhAdminClient = {
  from(table: "dh_orders"): DhOrdersQuery;
};

export function dhOrderStatusLabel(status: string): string {
  return isDhOrderStatus(status) ? DH_ORDER_STATUS_LABELS[status] : status;
}

function asNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Narrow compatibility adapter for the Phase 6A dh_* order tables.
 *
 * `types/database.ts` is generated from the legacy ZingoDelivery schema and
 * does not include the dh_* tables yet, so this module isolates the cast in
 * one place until the admin database types are regenerated in Phase 6B.
 * Existing legacy admin tables and routes are untouched.
 */
export async function listZingoDeliveryOrders(
  supabase: SupabaseClient<Database>,
  limit = 50,
): Promise<{ rows: DhAdminOrderRow[]; error: string | null }> {
  const client = supabase as unknown as DhAdminClient;
  const { data, error } = await client
    .from("dh_orders")
    .select(
      "id, order_code, status, pickup_address_text, dropoff_address_text, delivery_fee, cod_amount, total_collectable, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return { rows: [], error: error.message };
  }

  const rows = (data ?? []).map((raw) => {
    const record = raw as Record<string, unknown>;
    const status = String(record.status ?? "");
    return {
      id: String(record.id ?? ""),
      orderCode: String(record.order_code ?? ""),
      status,
      statusLabel: dhOrderStatusLabel(status),
      pickupAddressText: String(record.pickup_address_text ?? ""),
      dropoffAddressText: String(record.dropoff_address_text ?? ""),
      deliveryFee: asNumber(record.delivery_fee),
      codAmount: asNumber(record.cod_amount),
      totalCollectable: asNumber(record.total_collectable),
      createdAt: String(record.created_at ?? ""),
    };
  });

  return { rows, error: null };
}
