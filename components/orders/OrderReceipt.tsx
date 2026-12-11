import { MapPin, Wallet } from "lucide-react";
import Link from "next/link";

import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { OrderStatus } from "@/types/database";

export type ReceiptItem = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  slug?: string | null;
};

export default function OrderReceipt({
  status,
  items,
  subtotal,
  deliveryFee,
  distanceKm,
  totalPayable,
  address,
  detailHref,
}: {
  status: OrderStatus;
  items: ReceiptItem[];
  subtotal: number;
  deliveryFee: number;
  distanceKm: number;
  totalPayable: number;
  address: string;
  detailHref?: string;
}) {
  const cancelled = status === "cancelled";
  const paid = status === "delivered";
  const bannerTone = cancelled
    ? "bg-slate-700"
    : paid
      ? "bg-emerald-600"
      : "bg-brand-500";
  const bannerTitle = cancelled
    ? "Order cancelled — no cash due"
    : paid
      ? `Paid ${formatBdt(totalPayable)} in cash on delivery`
      : `Pay ${formatBdt(totalPayable)} in cash on delivery`;
  const bannerDetail = cancelled
    ? "No payment is collected for this order."
    : paid
      ? "This order has been delivered and settled."
      : "Keep the exact amount ready for your rider.";

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div
        className={`flex items-center gap-2.5 px-4 py-3 text-white ${bannerTone}`}
      >
        <Wallet size={18} className="shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black leading-tight">{bannerTitle}</p>
          <p className="text-[11px] font-medium text-white/85">
            {bannerDetail}
          </p>
        </div>
      </div>

      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Your items
          </h2>
          {detailHref && (
            <Link
              href={detailHref}
              className="text-xs font-bold text-brand-700 hover:text-brand-800"
            >
              Order details
            </Link>
          )}
        </div>

        <ul className="mt-2 divide-y divide-slate-100">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 py-2 text-sm"
            >
              {item.slug ? (
                <Link
                  href={`/products/${item.slug}`}
                  className="min-w-0 hover:text-brand-700"
                >
                  <span className="font-semibold text-slate-900">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="ml-1 text-xs text-slate-500">
                    @ {formatBdt(item.unitPrice)}
                  </span>
                </Link>
              ) : (
                <span className="min-w-0">
                  <span className="font-semibold text-slate-900">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="ml-1 text-xs text-slate-500">
                    @ {formatBdt(item.unitPrice)}
                  </span>
                </span>
              )}
              <span className="shrink-0 font-bold text-slate-900">
                {formatBdt(item.unitPrice * item.quantity)}
              </span>
            </li>
          ))}
        </ul>

        <dl className="mt-2 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-slate-600">Subtotal</dt>
            <dd className="font-semibold text-slate-900">
              {formatBdt(subtotal)}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-slate-600">
              Delivery
              {distanceKm > 0 && ` · ${formatNumber(distanceKm)} km`}
            </dt>
            <dd className="font-semibold text-slate-900">
              {deliveryFee > 0 ? formatBdt(deliveryFee) : "Free"}
            </dd>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-2">
            <dt className="font-bold text-slate-900">Total payable</dt>
            <dd className="text-lg font-black text-slate-900">
              {formatBdt(totalPayable)}
            </dd>
          </div>
        </dl>

        <p className="mt-3 flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-inset ring-slate-100">
          <MapPin
            size={14}
            className="mt-0.5 shrink-0 text-brand-600"
            aria-hidden="true"
          />
          <span className="min-w-0">{address}</span>
        </p>
      </div>
    </section>
  );
}
