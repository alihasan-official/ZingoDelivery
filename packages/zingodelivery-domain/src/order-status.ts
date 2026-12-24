export const DH_ORDER_STATUSES = [
  "pending",
  "accepted",
  "picked_up",
  "delivered",
  "cancelled",
] as const;

export type DhOrderStatus = (typeof DH_ORDER_STATUSES)[number];

export const DH_TERMINAL_ORDER_STATUSES: readonly DhOrderStatus[] = [
  "delivered",
  "cancelled",
];

export const DH_ORDER_TRANSITIONS: Readonly<
  Record<DhOrderStatus, readonly DhOrderStatus[]>
> = {
  pending: ["accepted", "cancelled"],
  accepted: ["picked_up", "cancelled"],
  picked_up: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const DH_ORDER_STATUS_LABELS: Readonly<Record<DhOrderStatus, string>> = {
  pending: "Finding a rider",
  accepted: "Rider on the way to pickup",
  picked_up: "Picked up · in transit",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export function isDhOrderStatus(value: unknown): value is DhOrderStatus {
  return (
    typeof value === "string" &&
    (DH_ORDER_STATUSES as readonly string[]).includes(value)
  );
}

export function isTerminalOrderStatus(status: DhOrderStatus): boolean {
  return DH_TERMINAL_ORDER_STATUSES.includes(status);
}

export function canTransitionOrder(
  from: DhOrderStatus,
  to: DhOrderStatus,
): boolean {
  return DH_ORDER_TRANSITIONS[from].includes(to);
}

export function nextOrderStatuses(from: DhOrderStatus): readonly DhOrderStatus[] {
  return DH_ORDER_TRANSITIONS[from];
}
