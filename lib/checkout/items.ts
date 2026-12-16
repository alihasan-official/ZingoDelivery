import { isUuid } from "@/lib/forms/parse";

export type OrderItemInput = { product_id: string; quantity: number };

export function parseOrderItems(raw: string): OrderItemInput[] | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 50) {
    return null;
  }

  const items: OrderItemInput[] = [];

  for (const entry of parsed) {
    if (typeof entry !== "object" || entry === null) {
      return null;
    }

    const record = entry as Record<string, unknown>;
    const productId = record.product_id;
    const quantity = record.quantity;

    if (typeof productId !== "string" || !isUuid(productId)) {
      return null;
    }

    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 999
    ) {
      return null;
    }

    const existing = items.find((item) => item.product_id === productId);

    if (existing) {
      existing.quantity = Math.min(999, existing.quantity + quantity);
    } else {
      items.push({ product_id: productId, quantity });
    }
  }

  return items;
}

/** Rounds a positive BDT amount to 2 decimals, matching SQL round(n, 2). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
