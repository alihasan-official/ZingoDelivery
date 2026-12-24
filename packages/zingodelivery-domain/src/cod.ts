import { DH_CURRENCY } from "./fees";
import { DH_ERROR_CODES, DhDomainError } from "./errors";

export const DH_PAYMENT_METHODS = ["cod"] as const;

export type DhPaymentMethod = (typeof DH_PAYMENT_METHODS)[number];

export const DH_COD_STATUSES = [
  "pending_collection",
  "collected",
  "pending_deposit",
  "reconciled",
  "disputed",
] as const;

export type DhCodStatus = (typeof DH_COD_STATUSES)[number];

export type DhCodCollection = {
  id: string;
  orderId: string;
  riderId: string;
  expectedAmount: number;
  collectedAmount: number;
  depositedAmount: number;
  status: DhCodStatus;
  collectedAt: string | null;
  depositedAt: string | null;
  currency: typeof DH_CURRENCY;
};

export const DH_EARNING_ENTRY_TYPES = [
  "delivery_earning",
  "bonus",
  "adjustment",
  "payout",
] as const;

export type DhEarningEntryType = (typeof DH_EARNING_ENTRY_TYPES)[number];

export const DH_EARNING_STATUSES = [
  "pending",
  "available",
  "paid",
  "reversed",
] as const;

export type DhEarningStatus = (typeof DH_EARNING_STATUSES)[number];

export type DhRiderEarningEntry = {
  id: string;
  riderId: string;
  orderId: string | null;
  entryType: DhEarningEntryType;
  amount: number;
  currency: typeof DH_CURRENCY;
  status: DhEarningStatus;
  description: string | null;
  createdAt: string;
  availableAt: string | null;
  paidAt: string | null;
};

export type DhOrderMoneySummary = {
  deliveryFee: number;
  codAmount: number;
  totalCollectable: number;
  riderEarning: number;
  currency: typeof DH_CURRENCY;
};

export function calculateTotalCollectable(
  deliveryFee: number,
  codAmount: number,
): number {
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
    throw new DhDomainError(DH_ERROR_CODES.INVALID_AMOUNT, "Delivery fee must be non-negative.");
  }
  if (!Number.isFinite(codAmount) || codAmount < 0) {
    throw new DhDomainError(DH_ERROR_CODES.INVALID_AMOUNT, "COD amount must be non-negative.");
  }
  return Math.round((deliveryFee + codAmount + Number.EPSILON) * 100) / 100;
}

export function summarizeOrderMoney(input: {
  deliveryFee: number;
  codAmount: number;
  riderEarning: number;
}): DhOrderMoneySummary {
  if (!Number.isFinite(input.riderEarning) || input.riderEarning < 0) {
    throw new DhDomainError(DH_ERROR_CODES.INVALID_AMOUNT, "Rider earning must be non-negative.");
  }
  return {
    deliveryFee: input.deliveryFee,
    codAmount: input.codAmount,
    totalCollectable: calculateTotalCollectable(input.deliveryFee, input.codAmount),
    riderEarning: input.riderEarning,
    currency: DH_CURRENCY,
  };
}
