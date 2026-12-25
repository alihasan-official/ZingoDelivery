/**
 * Delivery pricing rules mirrored from the web storefront and the
 * `place_cod_order` SQL function: a flat ৳30 delivery fee for orders that do
 * not reach the zone's free-delivery threshold, plus a ৳5 platform fee.
 * Order placement always uses the server-computed total.
 */
export const SHOP_PLATFORM_FEE = 5;
export const SHOP_BASE_DELIVERY_FEE = 30;

export function shopDeliveryFee(
  subtotal: number,
  freeDeliveryMin: number | null | undefined,
): number {
  if (
    typeof freeDeliveryMin === "number" &&
    Number.isFinite(freeDeliveryMin) &&
    subtotal >= freeDeliveryMin
  ) {
    return 0;
  }
  return SHOP_BASE_DELIVERY_FEE;
}

export function shopOrderTotal(
  subtotal: number,
  freeDeliveryMin: number | null | undefined,
): { deliveryFee: number; platformFee: number; total: number } {
  const deliveryFee = shopDeliveryFee(subtotal, freeDeliveryMin);
  return {
    deliveryFee,
    platformFee: SHOP_PLATFORM_FEE,
    total: Math.round((subtotal + deliveryFee + SHOP_PLATFORM_FEE) * 100) / 100,
  };
}
