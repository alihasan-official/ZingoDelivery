import type { OrderStatus } from "@/types/database";

export type OrderStatusTone =
  | "brand"
  | "emerald"
  | "amber"
  | "red"
  | "slate"
  | "blue";

export const ORDER_STATUS: Record<
  OrderStatus,
  { label: string; tone: OrderStatusTone }
> = {
  pending: { label: "Pending", tone: "amber" },
  confirmed: { label: "Confirmed", tone: "blue" },
  preparing: { label: "Preparing", tone: "brand" },
  ready_for_pickup: { label: "Ready for pickup", tone: "brand" },
  out_for_delivery: { label: "Out for delivery", tone: "blue" },
  delivered: { label: "Delivered", tone: "emerald" },
  cancelled: { label: "Cancelled", tone: "red" },
};

export const DELIVERY_TIMELINE: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
];

export function orderStatusIndex(status: OrderStatus): number {
  return DELIVERY_TIMELINE.indexOf(status);
}
