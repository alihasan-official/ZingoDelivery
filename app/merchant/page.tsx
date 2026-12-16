import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  Package,
  ShieldAlert,
  Store,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import { requireMerchant } from "@/lib/auth/require-merchant";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import { adminButton, adminCard } from "@/lib/ui/admin";

export const metadata: Metadata = { title: "Merchant overview · ZingoDelivery" };

export default async function MerchantOverviewPage() {
  const { supabase, user, profile } = await requireMerchant();

  const { data: store, error: storeError } = await supabase
    .from("merchants")
    .select("*")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (storeError) {
    return (
      <div>
        <PageHeader title="Merchant overview" />
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Store profile could not be loaded. Refresh to retry.
        </p>
      </div>
    );
  }

  if (!store) {
    return (
      <div>
        <PageHeader
          eyebrow="Merchant onboarding"
          title="Set up your store"
          description="Create your store profile before adding products. An admin will review and activate it."
        />
        <div className={`${adminCard} p-6 text-center`}>
          <Store size={30} className="mx-auto text-brand-600" aria-hidden="true" />
          <p className="mt-3 text-sm font-bold text-content">
            Your merchant account is ready.
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Add your store name, hours and contact details to start receiving orders.
          </p>
          <Link href="/merchant/store" className={`${adminButton} mt-4`}>
            Set up store profile
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  const storeId = store.id;
  const [pendingOrders, activeOrders, liveProducts, deliveredOrders, recentOrders] =
    await Promise.all([
      supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", storeId)
        .eq("status", "pending"),
      supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", storeId)
        .in("status", ["confirmed", "preparing"]),
      supabase
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", storeId)
        .eq("status", "published"),
      supabase
        .from("orders")
        .select("subtotal, discount_amount")
        .eq("merchant_id", storeId)
        .eq("status", "delivered"),
      supabase
        .from("orders")
        .select("id, order_number, customer_name, status, total_payable, created_at")
        .eq("merchant_id", storeId)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

  const loadError = [pendingOrders, activeOrders, liveProducts, deliveredOrders, recentOrders].some(
    (result) => Boolean(result.error),
  );

  const gross = (deliveredOrders.data ?? []).reduce(
    (sum, order) => sum + Number(order.subtotal) - Number(order.discount_amount ?? 0),
    0,
  );
  const commission = (gross * Number(store.commission_rate)) / 100;

  const kpis = [
    {
      label: "New orders",
      value: formatNumber(pendingOrders.count ?? 0),
      hint: "Waiting for your acceptance",
      icon: ClipboardList,
      tone: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
    },
    {
      label: "In preparation",
      value: formatNumber(activeOrders.count ?? 0),
      hint: "Accepted, not yet ready",
      icon: Store,
      tone: "bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300",
    },
    {
      label: "Live products",
      value: formatNumber(liveProducts.count ?? 0),
      hint: "Published in your catalog",
      icon: Package,
      tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
    },
    {
      label: "Estimated payout",
      value: formatBdt(Math.max(0, gross - commission)),
      hint: `After ${formatNumber(Number(store.commission_rate))}% commission`,
      icon: Wallet,
      tone: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Merchant overview"
        title={store.store_name}
        description={`Welcome back, ${profile.full_name?.trim() || "merchant"}. Manage orders and your catalog from one place.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {store.is_suspended ? (
              <StatusPill tone="red">Suspended</StatusPill>
            ) : store.is_active ? (
              <StatusPill tone="emerald">Store active</StatusPill>
            ) : (
              <StatusPill tone="amber">Awaiting admin approval</StatusPill>
            )}
          </div>
        }
      />

      {loadError && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Some store figures could not be loaded. Refresh to retry.
        </p>
      )}

      {store.is_suspended && (
        <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200" role="alert">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            Your store is suspended. New orders cannot be accepted and your
            products are hidden. Contact the Zingo admin team.
          </p>
        </div>
      )}

      {!store.is_active && !store.is_suspended && (
        <div className="mb-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="status">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            Your store is awaiting admin approval. You can finish your profile
            and catalog now; orders start once approved.
          </p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, hint, icon: Icon, tone }) => (
          <div key={label} className={`${adminCard} p-4`}>
            <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${tone}`}>
              <Icon size={17} aria-hidden="true" />
            </span>
            <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-muted">
              {label}
            </p>
            <p className="mt-0.5 text-2xl font-black tracking-tight text-content">
              {value}
            </p>
            <p className="mt-0.5 text-xs text-muted">{hint}</p>
          </div>
        ))}
      </div>

      <section className={`${adminCard} mt-5 p-4 sm:p-5`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-black uppercase tracking-wide text-muted">
            Recent orders
          </h2>
          <Link href="/merchant/orders" className="text-xs font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300">
            View all
          </Link>
        </div>
        {(recentOrders.data ?? []).length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line bg-surface-2 p-5 text-center text-sm text-muted">
            No merchant orders yet. Orders containing your products will appear here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {(recentOrders.data ?? []).map((order) => (
              <li key={order.id}>
                <Link
                  href={`/merchant/orders/${order.id}`}
                  className="flex flex-wrap items-center gap-3 py-3 text-sm transition hover:text-brand-700 dark:hover:text-brand-300"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-content">{order.order_number}</span>
                    <span className="block text-xs text-muted">
                      {order.customer_name} · {formatDhakaDateTime(order.created_at)}
                    </span>
                  </span>
                  <span className="font-bold tabular-nums text-content">
                    {formatBdt(Number(order.total_payable))}
                  </span>
                  <StatusPill
                    tone={
                      order.status === "pending"
                        ? "amber"
                        : order.status === "delivered"
                          ? "emerald"
                          : order.status === "cancelled"
                            ? "red"
                            : "brand"
                    }
                  >
                    {order.status.replace(/_/g, " ")}
                  </StatusPill>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
