import type { FulfillmentStatus } from "@/types/database";

export const FULFILLMENT_STEPS: FulfillmentStatus[] = [
  "pending",
  "sourced",
  "at_hub",
  "packed",
];

export const NEXT_FULFILLMENT_STATUS: Record<
  FulfillmentStatus,
  FulfillmentStatus | null
> = {
  pending: "sourced",
  sourced: "at_hub",
  at_hub: "packed",
  packed: null,
};

export const FULFILLMENT_LABEL: Record<FulfillmentStatus, string> = {
  pending: "Pending",
  sourced: "Sourced",
  at_hub: "At hub",
  packed: "Packed",
};

export const FULFILLMENT_ACTION_LABEL: Record<FulfillmentStatus, string> = {
  pending: "Mark sourced",
  sourced: "Mark at hub",
  at_hub: "Mark packed",
  packed: "Packed",
};
