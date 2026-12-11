import {
  AlertTriangle,
  ClipboardList,
  MapPin,
  Package,
  PlusCircle,
  ShoppingBag,
  Store,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import { requireAdmin } from "@/lib/auth/require-admin";
import { effectiveProductStatus } from "@/lib/products/status";
import { adminCard } from "@/lib/ui/admin";
import { formatBdt, formatNumber, startOfTodayDhakaIso } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Dashboard · Zingo Admin" };

type Kpi = {
  label: string;
  value: string;
  hint: string;
  href: string;
  icon: LucideIcon;
  badge: string;
};

export default async function AdminDashboardPage() {
  const { supabase, profile } = await requireAdmin();
  const startOfToday = startOfTodayDhakaIso();

  const [
    todayOrders,
    pendingTasks,
    sourceRows,
    productRows,
    codRows,
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfToday),
    supabase
      .from("fulfillment_tasks")
      .select("*", { count: "exact", head: true })
      .in("status", ["pending", "sourced", "at_hub"]),
    supabase
      .from("inventory_sources")
      .select("product_id, stock_qty, reserved_qty"),
    supabase.from("products").select("id, status, low_stock_threshold"),
    supabase
      .from("cod_ledger")
      .select("collected_amount, deposited_amount")
      .eq("status", "pending_deposit"),
  ]);

  const loadError =
    todayOrders.error ??
    pendingTasks.error ??
    sourceRows.error ??
    productRows.error ??
    codRows.error;

  const availableByProduct = new Map<string, number>();

  for (const source of sourceRows.data ?? []) {
    availableByProduct.set(
      source.product_id,
      (availableByProduct.get(source.product_id) ?? 0) +
        source.stock_qty -
        source.reserved_qty,
    );
  }

  const products = productRows.data ?? [];
  const liveProducts = products.filter(
    (product) =>
      effectiveProductStatus(
        product.status,
        Math.max(0, availableByProduct.get(product.id) ?? 0),
      ) === "published",
  ).length;

  const lowStockCount = products.filter((product) => {
    const available = Math.max(0, availableByProduct.get(product.id) ?? 0);
    const status = effectiveProductStatus(product.status, available);

    return (
      (status === "published" || status === "out_of_stock") &&
      available <= product.low_stock_threshold
    );
  }).length;

  const pendingCash = (codRows.data ?? []).reduce(
    (sum, row) => sum + Number(row.collected_amount) - Number(row.deposited_amount),
    0,
  );
  const pendingCashCount = codRows.data?.length ?? 0;

  const kpis: Kpi[] = [
    {
      label: "Today's Orders",
      value: formatNumber(todayOrders.count ?? 0),
      hint: "Placed since midnight (Dhaka)",
      href: "/admin/orders",
      icon: ShoppingBag,
      badge: "bg-brand-50 text-brand-600",
    },
    {
      label: "Pending Fulfillment",
      value: formatNumber(pendingTasks.count ?? 0),
      hint: "Tasks not yet packed",
      href: "/admin/orders",
      icon: ClipboardList,
      badge: "bg-sky-50 text-sky-600",
    },
    {
      label: "Live Products",
      value: formatNumber(liveProducts),
      hint: "Published with stock on hand",
      href: "/admin/products",
      icon: Package,
      badge: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Low Stock Alerts",
      value: formatNumber(lowStockCount),
      hint: "Visible products at or below threshold",
      href: "/admin/products",
      icon: AlertTriangle,
      badge: "bg-amber-50 text-amber-600",
    },
    {
      label: "Pending Rider Cash",
      value: formatBdt(pendingCash),
      hint: `${formatNumber(pendingCashCount)} collection(s) awaiting deposit`,
      href: "/admin/cod",
      icon: Wallet,
      badge: "bg-red-50 text-red-600",
    },
  ];

  const greeting = profile.full_name?.trim();

  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Dashboard"
        description={
          greeting
            ? `Welcome back, ${greeting}. Live operations across Chittagong.`
            : "Live operations across Chittagong."
        }
      />

      {loadError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          Some dashboard figures could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map(({ label, value, hint, href, icon: Icon, badge }) => (
          <Link
            key={label}
            href={href}
            className={`${adminCard} group flex flex-col gap-3 p-4 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md`}
          >
            <span
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${badge}`}
            >
              <Icon size={17} aria-hidden="true" />
            </span>
            <span>
              <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {label}
              </span>
              <span className="mt-1 block text-2xl font-black tracking-tight text-slate-900">
                {value}
              </span>
              <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
            </span>
          </Link>
        ))}
      </div>

      <section className="mt-7">
        <h2 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
          Quick actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Link
            href="/admin/products/new"
            className={`${adminCard} flex items-center gap-3 p-4 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-700`}
          >
            <PlusCircle size={19} className="text-brand-600" aria-hidden="true" />
            Add a product
          </Link>
          <Link
            href="/admin/suppliers?new=1"
            className={`${adminCard} flex items-center gap-3 p-4 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-700`}
          >
            <Store size={19} className="text-brand-600" aria-hidden="true" />
            Add a supplier
          </Link>
          <Link
            href="/admin/zones"
            className={`${adminCard} flex items-center gap-3 p-4 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-700`}
          >
            <MapPin size={19} className="text-brand-600" aria-hidden="true" />
            Manage delivery zones
          </Link>
        </div>
      </section>
    </div>
  );
}
