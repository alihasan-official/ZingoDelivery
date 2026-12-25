import type { StatusTone } from "@/lib/format";

const SHOP_ORDER_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "Pending",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const SHOP_PAYMENT_STATUS_LABELS: Readonly<Record<string, string>> = {
  unpaid: "Cash on delivery",
  collected_by_rider: "Cash collected",
  deposited: "Cash settled",
};

export function shopOrderStatusLabel(status: string): string {
  return SHOP_ORDER_STATUS_LABELS[status] ?? status;
}

export function shopPaymentStatusLabel(status: string): string {
  return SHOP_PAYMENT_STATUS_LABELS[status] ?? status;
}

export function shopOrderStatusTone(status: string): StatusTone {
  switch (status) {
    case "delivered":
      return "success";
    case "cancelled":
      return "danger";
    case "pending":
      return "warning";
    case "confirmed":
    case "preparing":
    case "ready_for_pickup":
    case "out_for_delivery":
      return "brand";
    default:
      return "neutral";
  }
}
