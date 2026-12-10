import { ORDER_STATUS, type OrderStatusTone } from "@/lib/orders/status";
import type { OrderStatus } from "@/types/database";

const TONES: Record<OrderStatusTone, string> = {
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  slate: "bg-slate-100 text-slate-600 ring-slate-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
};

export default function OrderStatusPill({ status }: { status: OrderStatus }) {
  const { label, tone } = ORDER_STATUS[status];

  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ring-1 ring-inset ${TONES[tone]}`}
    >
      {label}
    </span>
  );
}
