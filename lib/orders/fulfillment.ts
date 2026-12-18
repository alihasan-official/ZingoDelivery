import type { FulfillmentStatus } from "@/types/database";

export const FULFILLMENT_STEPS: FulfillmentStatus[] = [
  "pending",
  "sourced",
  "packed",
];

export const NEXT_FULFILLMENT_STATUS: Record<
  FulfillmentStatus,
  FulfillmentStatus | null
> = {
  pending: "sourced",
  sourced: "packed",
  packed: null,
};

export const FULFILLMENT_LABEL: Record<FulfillmentStatus, string> = {
  pending: "Pending",
  sourced: "Sourced",
  packed: "Packed",
};

export const FULFILLMENT_ACTION_LABEL: Record<FulfillmentStatus, string> = {
  pending: "Mark sourced",
  sourced: "Mark packed",
  packed: "Packed",
};
