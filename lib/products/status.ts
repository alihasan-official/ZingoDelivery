import type { ProductStatus } from "@/types/database";

/**
 * Statuses whose visibility is tied to live inventory. A product in either
 * state stays on the storefront; only its sold-out badge changes.
 */
export function isAvailabilityManaged(status: ProductStatus): boolean {
  return status === "published" || status === "out_of_stock";
}

/** Status an admin picks manually. Out of stock is derived from stock. */
export type ManualProductStatus = Exclude<ProductStatus, "out_of_stock">;

/** Map a stored status onto the manual status shown in the product form. */
export function manualStatusFor(status: ProductStatus): ManualProductStatus {
  return status === "out_of_stock" ? "published" : status;
}

/** True when the product should appear on the customer storefront. */
export function isStorefrontVisible(status: ProductStatus): boolean {
  return isAvailabilityManaged(status);
}

/**
 * Effective status shown to admins and customers. Published products with no
 * available stock read as out of stock; draft/unavailable/discontinued are
 * left untouched.
 */
export function effectiveProductStatus(
  status: ProductStatus,
  availableStock: number,
): ProductStatus {
  if (!isAvailabilityManaged(status)) {
    return status;
  }

  return availableStock > 0 ? "published" : "out_of_stock";
}

/** Status to persist after a stock change for an availability-managed row. */
export function availabilityStatus(availableStock: number): ProductStatus {
  return availableStock > 0 ? "published" : "out_of_stock";
}
