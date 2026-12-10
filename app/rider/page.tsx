import {
  ArrowRight,
  Bike,
  CheckCircle2,
  MapPin,
  Package,
  Phone,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import OrderStatusPill from "@/components/storefront/OrderStatusPill";
import { requireRider } from "@/lib/auth/require-rider";
import {
  formatBdt,
  formatDhakaDateTime,
  formatNumber,
  startOfTodayDhakaIso,
} from "@/lib/utils/format";

export const metadata: Metadata = { title: "Deliveries · Zingo Rider" };

const ACTIVE_STATUSES = ["ready_for_pickup", "out_for_delivery"] as const;

export default async function RiderHomePage() {
  const { supabase, user, profile } = await requireRider();

  const [ordersResult, ledgerResult] = await Promise.all([
    supabase
      .from("orders")
      .select("*")
      .eq("rider_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("cod_ledger")
      .select("collected_amount, deposited_amount, status")
      .eq("rider_id", user.id),
  ]);

  const orders = ordersResult.data ?? [];
  const ledger = ledgerResult.data ?? [];

  const activeOrders = orders.filter((order) =>
    (ACTIVE_STATUSES as readonly string[]).includes(order.status),
  );

  const startOfToday = startOfTodayDhakaIso();
  const deliveredToday = orders.filter(
    (order) =>
      order.status === "delivered" &&
      order.delivered_at !== null &&
      order.delivered_at >= startOfToday,
  ).length;

  const pendingCash = ledger
    .filter((row) => row.status === "pending_deposit")
    .reduce(
      (sum, row) =>
        sum +
        Math.max(
          0,
          Number(row.collected_amount) - Number(row.deposited_amount),
        ),
      0,
    );

  const history = orders
    .filter(
      (order) =>
        order.status === "delivered" || order.status === "cancelled",
    )
    .slice(0, 12);

  const loadError = ordersResult.error ?? ledgerResult.error;
  const firstName = profile.full_name?.trim().split(/\s+/)[0];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-600">
            Rider console
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
            {firstName ? `Hi, ${firstName}` : "Your deliveries"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            You only see orders assigned to you. Never open supplier data.
          </p>
        </div>
        <Link
          href="/profile"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Profile
        </Link>
      </div>

      {loadError && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          Deliveries could not be fully loaded. Refresh to retry.
        </p>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Active
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-slate-900">
            {formatNumber(activeOrders.length)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Delivered today
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-emerald-700">
            {formatNumber(deliveredToday)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Cash to deposit
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-amber-700">
            {formatBdt(pendingCash)}
          </p>
        </div>
      </div>

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Assigned now
          </h2>
          <span className="text-xs text-slate-500">
            {formatNumber(activeOrders.length)} active
          </span>
        </div>

        {activeOrders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <Bike
              size={30}
              className="mx-auto text-slate-400"
              aria-hidden="true"
            />
            <p className="mt-3 text-base font-bold text-slate-900">
              No active deliveries
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
              The admin assigns orders once they are packed and ready for
              pickup. Check back shortly.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {activeOrders.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/rider/orders/${order.id}`}
                  className="group block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black tracking-tight text-slate-900">
                          {order.order_number}
                        </span>
                        <OrderStatusPill status={order.status} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {order.customer_name} ·{" "}
                        {formatDhakaDateTime(order.created_at)}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                        Collect
                      </p>
                      <p className="text-lg font-black text-slate-900">
                        {formatBdt(Number(order.total_payable))}
                      </p>
                    </div>
                  </div>

                  <p className="mt-2 line-clamp-1 text-xs text-slate-600">
                    <MapPin
                      size={12}
                      className="mr-1 inline align-[-1px] text-brand-600"
                      aria-hidden="true"
                    />
                    {order.delivery_address}
                  </p>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2">
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Phone size={12} aria-hidden="true" />
                      {order.customer_phone}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 group-hover:text-brand-800">
                      Open delivery
                      <ArrowRight size={13} aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Recent history
          </h2>
          <Link
            href="/orders"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-brand-700"
          >
            <Package size={13} aria-hidden="true" />
            My purchases
          </Link>
        </div>

        {history.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-600 shadow-sm">
            Completed deliveries will show up here.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {history.map((order) => (
              <li
                key={order.id}
                className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {order.order_number}
                    </span>
                    <OrderStatusPill status={order.status} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {order.customer_name} ·{" "}
                    {formatDhakaDateTime(
                      order.delivered_at ?? order.created_at,
                    )}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-black text-slate-900">
                    {formatBdt(Number(order.total_payable))}
                  </p>
                  {order.status === "delivered" && (
                    <p className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                      <CheckCircle2 size={10} aria-hidden="true" />
                      Delivered
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-5 flex items-start gap-1.5 rounded-2xl bg-slate-100 px-3 py-2.5 text-xs text-slate-600">
        <Wallet size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        Deposit collected cash with the admin team. Your COD ledger updates once
        they record the handover.
      </p>
    </main>
  );
}
