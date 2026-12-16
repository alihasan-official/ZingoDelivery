import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireMerchant } from "@/lib/auth/require-merchant";
import { formatBdt, formatDhakaDateTime } from "@/lib/utils/format";
import { adminCard } from "@/lib/ui/admin";
import type { OrderStatus } from "@/types/database";

export const metadata: Metadata = { title: "Merchant orders · ZingoDelivery" };

const STATUS_TABS: Array<OrderStatus | "all"> = [
  "all",
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "cancelled",
];

const TAB_LABEL: Record<OrderStatus | "all", string> = {
  all: "All",
  pending: "New",
  confirmed: "Accepted",
  preparing: "Preparing",
  ready_for_pickup: "Ready",
  out_for_delivery: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

function parseStatus(value: string | undefined): OrderStatus | "all" {
  return value && (STATUS_TABS as string[]).includes(value)
    ? (value as OrderStatus)
    : "all";
}

export default async function MerchantOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status: statusParam } = await searchParams;
  const selected = parseStatus(statusParam);
  const { supabase, user } = await requireMerchant();

  const { data: store } = await supabase
    .from("merchants")
    .select("id, store_name, is_active, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!store) {
    return (
      <div>
        <PageHeader eyebrow="Merchant" title="Orders" />
        <div className={`${adminCard} p-6 text-center text-sm text-muted`}>
          Set up your store profile first to start receiving orders.{" "}
          <Link href="/merchant/store" className="font-bold text-brand-700 underline dark:text-brand-300">
            Set up store
          </Link>
        </div>
      </div>
    );
  }

  let query = supabase
    .from("orders")
    .select("id, order_number, customer_name, status, total_payable, created_at, promo_code, discount_amount")
    .eq("merchant_id", store.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (selected !== "all") {
    query = query.eq("status", selected);
  }

  const { data: orders, error } = await query;
  const rows = orders ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Merchant"
        title="Orders"
        description="Accept new orders, start preparation and mark them ready for rider pickup."
      />

      {store.is_suspended && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Your store is suspended. Orders are read-only until an admin reactivates it.
        </p>
      )}

      <div className="hide-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {STATUS_TABS.map((status) => {
          const active = selected === status;
          return (
            <Link
              key={status}
              href={status === "all" ? "/merchant/orders" : `/merchant/orders?status=${status}`}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                active
                  ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                  : "border-line bg-surface text-muted hover:bg-surface-2"
              }`}
            >
              {TAB_LABEL[status]}
            </Link>
          );
        })}
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Orders could not be loaded. Refresh to retry.
        </p>
      ) : rows.length === 0 ? (
        <div className={`${adminCard} mt-4 p-8 text-center`}>
          <ClipboardList size={26} className="mx-auto text-subtle" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-content">No orders in this view</p>
          <p className="mt-1 text-xs text-muted">
            Orders containing your products appear here as soon as customers check out.
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {rows.map((order) => (
            <li key={order.id}>
              <Link
                href={`/merchant/orders/${order.id}`}
                className={`${adminCard} flex flex-wrap items-center gap-3 p-4 transition hover:border-brand-300`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black text-content">
                    {order.order_number}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {order.customer_name} · {formatDhakaDateTime(order.created_at)}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-black tabular-nums text-content">
                    {formatBdt(Number(order.total_payable))}
                  </span>
                  {Number(order.discount_amount) > 0 && (
                    <span className="block text-[11px] text-emerald-700 dark:text-emerald-300">
                      Promo −{formatBdt(Number(order.discount_amount))}
                    </span>
                  )}
                </span>
                <OrderStatusPill status={order.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
