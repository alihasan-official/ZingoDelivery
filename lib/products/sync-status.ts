import type { SupabaseClient } from "@supabase/supabase-js";

import {
  availabilityStatus,
  isAvailabilityManaged,
} from "@/lib/products/status";
import type { Database } from "@/types/database";

/**
 * Keep a product's published/out_of_stock status aligned with live stock.
 * Draft, unavailable, and discontinued products are never changed.
 *
 * Returns an error message when the refresh could not be written, otherwise
 * null. UI still derives the effective status from stock, so this is a
 * best-effort consistency pass.
 */
export async function syncProductStatusFromStock(
  supabase: SupabaseClient<Database>,
  productId: string,
): Promise<string | null> {
  const [productResult, sourcesResult] = await Promise.all([
    supabase
      .from("products")
      .select("status")
      .eq("id", productId)
      .maybeSingle(),
    supabase
      .from("inventory_sources")
      .select("stock_qty, reserved_qty")
      .eq("product_id", productId),
  ]);

  if (productResult.error) {
    return productResult.error.message;
  }

  if (sourcesResult.error) {
    return sourcesResult.error.message;
  }

  const product = productResult.data;

  if (!product || !isAvailabilityManaged(product.status)) {
    return null;
  }

  const available = Math.max(
    0,
    (sourcesResult.data ?? []).reduce(
      (sum, source) => sum + source.stock_qty - source.reserved_qty,
      0,
    ),
  );
  const nextStatus = availabilityStatus(available);

  if (nextStatus === product.status) {
    return null;
  }

  const { error } = await supabase
    .from("products")
    .update({ status: nextStatus })
    .eq("id", productId);

  return error ? error.message : null;
}
