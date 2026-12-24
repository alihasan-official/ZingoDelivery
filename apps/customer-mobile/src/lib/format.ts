import {
  DH_ORDER_STATUS_LABELS,
  isDhOrderStatus,
  type DhOrderStatus,
} from "@zingodelivery/domain";

export type StatusTone =
  | "brand"
  | "neutral"
  | "success"
  | "warning"
  | "danger";

export function formatBdt(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const fixed = Number.isInteger(safe) ? safe.toFixed(0) : safe.toFixed(2);
  return `\u09F3${fixed}`;
}

export function formatBdtDecimal(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `\u09F3${safe.toFixed(2)}`;
}

export function statusLabel(status: string): string {
  return isDhOrderStatus(status) ? DH_ORDER_STATUS_LABELS[status] : status;
}

export function statusTone(status: string): StatusTone {
  switch (status) {
    case "delivered":
      return "success";
    case "cancelled":
      return "danger";
    case "pending":
      return "warning";
    case "accepted":
    case "picked_up":
      return "brand";
    default:
      return "neutral";
  }
}

export function isActiveStatus(status: string): boolean {
  return status === "pending" || status === "accepted" || status === "picked_up";
}

export function canCustomerCancel(status: string): boolean {
  return status === "pending" || status === "accepted";
}

export function statusStep(status: DhOrderStatus): number {
  switch (status) {
    case "pending":
      return 0;
    case "accepted":
      return 1;
    case "picked_up":
      return 2;
    case "delivered":
      return 3;
    default:
      return -1;
  }
}

export function firstName(
  fullName: string | null | undefined,
  fallback = "there",
): string {
  const trimmed = fullName?.trim();
  if (!trimmed) {
    return fallback;
  }
  return trimmed.split(/\s+/)[0] ?? fallback;
}

export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (parts.length === 0) {
    return "Z";
  }
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

export function greetingForNow(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 17) {
    return "Good afternoon";
  }
  return "Good evening";
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return "—";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  const hours24 = date.getHours();
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${date.getDate()} ${MONTHS[date.getMonth()]} · ${hours12}:${minutes} ${suffix}`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) {
    return "—";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  const hours24 = date.getHours();
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours12}:${minutes} ${suffix}`;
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
    return `${mins} min ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return `${hours} hr ago`;
  }
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export function truncate(text: string, max = 72): string {
  const clean = text.trim();
  if (clean.length <= max) {
    return clean;
  }
  return `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
