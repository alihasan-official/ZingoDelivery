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
    ? "bg-ink"
    : paid
      ? "bg-gradient-to-r from-brand-600 to-brand-700"
      : "bg-gradient-to-r from-brand-500 to-brand-600";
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
    <section className="card overflow-hidden">
      <div
        className={`flex items-center gap-2.5 px-4 py-3.5 text-white ${bannerTone}`}
      >
        <Wallet size={18} className="shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black leading-tight">{bannerTitle}</p>
          <p className="text-[11px] font-medium text-white/85">
            {bannerDetail}
          </p>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
            Your items
          </h2>
          {detailHref && (
            <Link
              href={detailHref}
              className="text-xs font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
            >
              Order details
            </Link>
          )}
        </div>

        <ul className="mt-2 divide-y divide-line">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 py-2.5 text-sm"
            >
              {item.slug ? (
                <Link
                  href={`/products/${item.slug}`}
                  className="min-w-0 transition hover:text-brand-700 dark:hover:text-brand-300"
                >
                  <span className="font-semibold text-content">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="ml-1 text-xs text-subtle">
                    @ {formatBdt(item.unitPrice)}
                  </span>
                </Link>
              ) : (
                <span className="min-w-0">
                  <span className="font-semibold text-content">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="ml-1 text-xs text-subtle">
                    @ {formatBdt(item.unitPrice)}
                  </span>
                </span>
              )}
              <span className="shrink-0 font-bold text-content">
                {formatBdt(item.unitPrice * item.quantity)}
              </span>
            </li>
          ))}
        </ul>

        <dl className="mt-2 space-y-2 border-t border-line pt-3 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd className="font-semibold text-content">
              {formatBdt(subtotal)}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-muted">
              Delivery
              {distanceKm > 0 && ` · ${formatNumber(distanceKm)} km`}
            </dt>
            <dd className="font-semibold text-content">
              {deliveryFee > 0 ? formatBdt(deliveryFee) : "Free"}
            </dd>
          </div>
          <div className="flex items-center justify-between border-t border-line pt-2.5">
            <dt className="font-bold text-content">Total payable</dt>
            <dd className="text-lg font-black tracking-tight text-content">
              {formatBdt(totalPayable)}
            </dd>
          </div>
        </dl>

        <p className="mt-3 flex items-start gap-2 rounded-2xl border border-line bg-surface-2 px-3 py-2.5 text-xs text-muted">
          <MapPin
            size={14}
            className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
            aria-hidden="true"
          />
          <span className="min-w-0">{address}</span>
        </p>
      </div>
    </section>
  );
}
