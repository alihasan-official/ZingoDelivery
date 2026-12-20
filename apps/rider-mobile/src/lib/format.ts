import type { OrderStatus, TripStopStatus } from "@/rider/types";

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const STATUS_RIDER_HINTS: Record<OrderStatus, string> = {
  pending: "Waiting for confirmation",
  confirmed: "Order confirmed",
  preparing: "Store is preparing the order",
  ready_for_pickup: "Collect from the pickup stops now",
  out_for_delivery: "Head to the customer and collect cash",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export function orderStatusLabel(status: string): string {
  return status in STATUS_LABELS
    ? STATUS_LABELS[status as OrderStatus]
    : status.replace(/_/g, " ");
}

export function orderStatusHint(status: string): string {
  return status in STATUS_RIDER_HINTS
    ? STATUS_RIDER_HINTS[status as OrderStatus]
    : "Delivery update";
}

export type StatusTone =
  | "brand"
  | "neutral"
  | "success"
  | "warning"
  | "danger";

export function orderStatusTone(status: string): StatusTone {
  switch (status) {
    case "ready_for_pickup":
      return "warning";
    case "out_for_delivery":
      return "brand";
    case "delivered":
      return "success";
    case "cancelled":
      return "danger";
    case "confirmed":
    case "preparing":
      return "warning";
    default:
      return "neutral";
  }
}

export function tripStopStatusLabel(status: TripStopStatus | string): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "arrived":
      return "Arrived";
    case "completed":
      return "Completed";
    case "failed":
      return "Issue reported";
    case "skipped":
      return "Skipped";
    default:
      return String(status).replace(/_/g, " ");
  }
}

export function tripStopStatusTone(status: TripStopStatus | string): StatusTone {
  switch (status) {
    case "completed":
      return "success";
    case "failed":
      return "danger";
    case "arrived":
      return "brand";
    case "skipped":
      return "neutral";
    default:
      return "warning";
  }
}

export function formatBdt(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const fixed = Number.isInteger(safe) ? safe.toFixed(0) : safe.toFixed(2);
  return `\u09F3${fixed}`;
}

export function formatBdtDecimal(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `\u09F3${safe.toFixed(2)}`;
}

export function formatKm(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) {
    return "—";
  }
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) {
    return "—";
  }
  if (minutes < 1) {
    return "<1 min";
  }
  return `${Math.round(minutes)} min`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) {
    return "—";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return "—";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) {
    return "—";
  }
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return "just now";
  }
  const mins = Math.floor(ms / 60000);
  if (mins < 1) {
    return "just now";
  }
  if (mins < 60) {
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    const rem = mins % 60;
    return rem > 0 ? `${hours}h ${rem}m ago` : `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 17) {
    return "Good afternoon";
  }
  return "Good evening";
}

export function firstName(fullName: string | null | undefined): string {
  const trimmed = (fullName ?? "").trim();
  if (!trimmed) {
    return "Rider";
  }
  return trimmed.split(/\s+/)[0] ?? "Rider";
}

/** Up to two uppercase initials for the rider avatar badge. */
export function initialsOf(fullName: string | null | undefined): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "ZR";
  }
  const first = parts[0]?.charAt(0) ?? "";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? "") : "";
  return `${first}${second}`.toUpperCase() || "ZR";
}
