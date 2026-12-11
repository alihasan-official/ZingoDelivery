import { ORDER_STATUS, type OrderStatusTone } from "@/lib/orders/status";
import type { OrderStatus } from "@/types/database";

const TONES: Record<OrderStatusTone, string> = {
  brand:
    "bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-950/50 dark:text-brand-300 dark:ring-brand-900",
  emerald:
    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900",
  amber:
    "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900",
  red: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900",
  slate:
    "bg-surface-2 text-muted ring-line dark:bg-surface-2 dark:text-muted dark:ring-line",
  blue: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:ring-sky-900",
};

export default function OrderStatusPill({ status }: { status: OrderStatus }) {
  const { label, tone } = ORDER_STATUS[status];

  return (
    <span
      className={`badge ring-1 ring-inset ${TONES[tone]}`}
    >
      {label}
    </span>
  );
}
