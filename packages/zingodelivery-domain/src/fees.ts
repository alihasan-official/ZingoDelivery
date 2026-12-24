import { DH_ERROR_CODES, DhDomainError } from "./errors";

export const DH_CURRENCY = "BDT";

/**
 * Reconstructed Phase 6A fee configuration.
 *
 * The original APK exposed a DELIVERY_FEE symbol but no readable pricing
 * formula; these values are an explicit, configurable default rather than a
 * claim of recovered production pricing. Keep this in sync with the seeded
 * values in supabase/migrations/053_deliveryhobe_foundation.sql.
 */
export type DhFeeConfig = {
  readonly baseFee: number;
  readonly perKmFee: number;
  readonly serviceFee: number;
  readonly minimumFee: number;
  readonly maxDistanceKm: number;
  readonly pricingVersion: string;
};

export const DH_DEFAULT_FEE_CONFIG: DhFeeConfig = {
  baseFee: 30,
  perKmFee: 15,
  serviceFee: 0,
  minimumFee: 30,
  maxDistanceKm: 50,
  pricingVersion: "phase6a-v1",
};

export type DhFeeQuoteBreakdown = {
  distanceKm: number;
  baseFee: number;
  distanceFee: number;
  serviceFee: number;
  discountAmount: number;
  totalFee: number;
  currency: typeof DH_CURRENCY;
  pricingVersion: string;
};

export type DhFeeQuoteInput = {
  distanceKm: number;
  discountAmount?: number;
};

export function roundBdt(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateDeliveryFee(
  input: DhFeeQuoteInput,
  config: DhFeeConfig = DH_DEFAULT_FEE_CONFIG,
): DhFeeQuoteBreakdown {
  const { distanceKm } = input;
  const discountAmount = input.discountAmount ?? 0;

  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new DhDomainError(DH_ERROR_CODES.INVALID_FEE_QUOTE, "Distance must be a non-negative number.");
  }
  if (distanceKm > config.maxDistanceKm) {
    throw new DhDomainError(
      DH_ERROR_CODES.INVALID_FEE_QUOTE,
      `Distance exceeds the ${config.maxDistanceKm} km service limit.`,
    );
  }
  if (!Number.isFinite(discountAmount) || discountAmount < 0) {
    throw new DhDomainError(DH_ERROR_CODES.INVALID_FEE_QUOTE, "Discount must be a non-negative number.");
  }

  const baseFee = roundBdt(config.baseFee);
  const distanceFee = roundBdt(distanceKm * config.perKmFee);
  const serviceFee = roundBdt(config.serviceFee);
  const subtotal = roundBdt(baseFee + distanceFee + serviceFee);
  if (discountAmount > subtotal) {
    throw new DhDomainError(DH_ERROR_CODES.INVALID_FEE_QUOTE, "Discount cannot exceed the fee subtotal.");
  }

  const totalFee = roundBdt(Math.max(subtotal - discountAmount, config.minimumFee));

  return {
    distanceKm: roundBdt(distanceKm),
    baseFee,
    distanceFee,
    serviceFee,
    discountAmount: roundBdt(discountAmount),
    totalFee,
    currency: DH_CURRENCY,
    pricingVersion: config.pricingVersion,
  };
}

export function validateFeeQuoteBreakdown(
  quote: DhFeeQuoteBreakdown,
): { ok: true } | { ok: false; code: typeof DH_ERROR_CODES.INVALID_FEE_QUOTE; message: string } {
  const numericFields: Array<[string, number]> = [
    ["distanceKm", quote.distanceKm],
    ["baseFee", quote.baseFee],
    ["distanceFee", quote.distanceFee],
    ["serviceFee", quote.serviceFee],
    ["discountAmount", quote.discountAmount],
    ["totalFee", quote.totalFee],
  ];

  for (const [name, value] of numericFields) {
    if (!Number.isFinite(value) || value < 0) {
      return {
        ok: false,
        code: DH_ERROR_CODES.INVALID_FEE_QUOTE,
        message: `${name} must be a non-negative finite number.`,
      };
    }
  }

  const expectedTotal = roundBdt(
    quote.baseFee + quote.distanceFee + quote.serviceFee - quote.discountAmount,
  );
  if (roundBdt(quote.totalFee) !== expectedTotal) {
    return {
      ok: false,
      code: DH_ERROR_CODES.INVALID_FEE_QUOTE,
      message: "Total fee does not match the quote breakdown.",
    };
  }
  if (quote.currency !== DH_CURRENCY) {
    return {
      ok: false,
      code: DH_ERROR_CODES.INVALID_FEE_QUOTE,
      message: `Currency must be ${DH_CURRENCY}.`,
    };
  }

  return { ok: true };
}
