import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  MapPin,
  Package,
  PlusCircle,
  RotateCcw,
  ShoppingBag,
  Store,
  Truck,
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
import type { ProductStatus } from "@/types/database";

export const metadata: Metadata = { title: "Dashboard · Zingo Admin" };

type Kpi = {
  label: string;
  value: string;
  hint: string;
  href: string;
  icon: LucideIcon;
  badge: string;
};

type QueueItem = {
  key: string;
  label: string;
  count: number;
  hint: string;
  href: string;
  icon: LucideIcon;
  tone: string;
};

export default async function AdminDashboardPage() {
  const { supabase, profile } = await requireAdmin();
  const startOfToday = startOfTodayDhakaIso();
  const unclaimedCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();

  const [todayOrders, pendingTasks, unclaimedOrders, pendingReturns] =
    await Promise.all([
      supabase
        .from("orders")
        .select("*", { count: "exact", head: true })
        .gte("created_at", startOfToday),
      supabase
        .from("fulfillment_tasks")
        .select("*", { count: "exact", head: true })
        .in("status", ["pending", "sourced", "at_hub"]),
      supabase
        .from("orders")
        .select("*", { count: "exact", head: true })
        .is("rider_id", null)
        .in("status", ["confirmed", "preparing", "ready_for_pickup"])
        .lt("created_at", unclaimedCutoff),
      supabase
        .from("returns_refunds")
        .select("*", { count: "exact", head: true })
        .eq("status", "requested"),
    ]);

  // PostgREST caps unbounded selects at 1000 rows, which silently
  // undercounts stock/cash KPIs once the catalog or ledger grows.
  // Page through in 1000-row ranges until a short page arrives.
  const PAGE_SIZE = 1000;
  type SourceRow = { product_id: string; stock_qty: number; reserved_qty: number };
  type ProductRow = {
    id: string;
    status: ProductStatus;
    low_stock_threshold: number;
  };
  type CodRow = { collected_amount: number; deposited_amount: number };

  const sourceRowsData: SourceRow[] = [];
  let sourceError: string | null = null;
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("inventory_sources")
      .select("product_id, stock_qty, reserved_qty")
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) {
      sourceError = error.message;
      break;
    }
    sourceRowsData.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }

  const productRowsData: ProductRow[] = [];
  let productError: string | null = null;
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("products")
      .select("id, status, low_stock_threshold")
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) {
      productError = error.message;
      break;
    }
    productRowsData.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }

  const codRowsData: CodRow[] = [];
  let codError: string | null = null;
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("cod_ledger")
      .select("collected_amount, deposited_amount")
      .eq("status", "pending_deposit")
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) {
      codError = error.message;
      break;
    }
    codRowsData.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }

  const loadError =
    todayOrders.error ??
    pendingTasks.error ??
    sourceError ??
    productError ??
    codError ??
    unclaimedOrders.error ??
    pendingReturns.error;

  const availableByProduct = new Map<string, number>();

  for (const source of sourceRowsData) {
    availableByProduct.set(
      source.product_id,
      (availableByProduct.get(source.product_id) ?? 0) +
        source.stock_qty -
        source.reserved_qty,
    );
  }

  const products = productRowsData;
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

  const pendingCash = codRowsData.reduce(
    (sum, row) => sum + Number(row.collected_amount) - Number(row.deposited_amount),
    0,
  );
  const pendingCashCount = codRowsData.length;

  const kpis: Kpi[] = [
    {
      label: "Today's Orders",
      value: formatNumber(todayOrders.count ?? 0),
      hint: "Placed since midnight (Dhaka)",
      href: "/admin/orders",
      icon: ShoppingBag,
      badge: "bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300",
    },
    {
      label: "Pending Fulfillment",
      value: formatNumber(pendingTasks.count ?? 0),
      hint: "Tasks not yet packed",
      href: "/admin/orders",
      icon: ClipboardList,
      badge: "bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-200",
    },
    {
      label: "Live Products",
      value: formatNumber(liveProducts),
      hint: "Published with stock on hand",
      href: "/admin/products",
      icon: Package,
      badge: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-200",
    },
    {
      label: "Low Stock Alerts",
      value: formatNumber(lowStockCount),
      hint: "Visible products at or below threshold",
      href: "/admin/products",
      icon: AlertTriangle,
      badge: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-200",
    },
    {
      label: "Pending Rider Cash",
      value: formatBdt(pendingCash),
      hint: `${formatNumber(pendingCashCount)} collection(s) awaiting deposit`,
      href: "/admin/cod",
      icon: Wallet,
      badge: "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-200",
    },
  ];

  const greeting = profile.full_name?.trim();

  const queueItems: QueueItem[] = [
    {
      key: "unclaimed",
      label: "Unclaimed orders",
      count: unclaimedOrders.count ?? 0,
      hint: "Waiting 10+ minutes without a rider",
      href: "/admin/orders",
      icon: Truck,
      tone: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
    },
    {
      key: "returns",
      label: "Return requests",
      count: pendingReturns.count ?? 0,
      hint: "Customer requests awaiting review",
      href: "/admin/returns?status=requested",
      icon: RotateCcw,
      tone: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
    },
    {
      key: "cash",
      label: "Cash deposits",
      count: pendingCashCount,
      hint: `${formatBdt(pendingCash)} collected by riders`,
      href: "/admin/cod",
      icon: Wallet,
      tone: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
    },
    {
      key: "stock",
      label: "Low stock",
      count: lowStockCount,
      hint: "Visible products at or below threshold",
      href: "/admin/products",
      icon: AlertTriangle,
      tone: "bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300",
    },
  ].filter((item) => item.count > 0);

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
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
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
              <span className="block text-[11px] font-bold uppercase tracking-wide text-muted">
                {label}
              </span>
              <span className="mt-1 block text-2xl font-black tracking-tight text-content">
                {value}
              </span>
              <span className="mt-0.5 block text-xs text-muted">{hint}</span>
            </span>
          </Link>
        ))}
      </div>

      <section className="mt-7">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
            Action queue
          </h2>
          {queueItems.length > 0 && (
            <span className="badge border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              {formatNumber(queueItems.length)} open
            </span>
          )}
        </div>

        {queueItems.length === 0 ? (
          <div
            className={`${adminCard} flex items-center gap-3 p-4 text-sm text-muted`}
          >
            <CheckCircle2
              size={18}
              className="shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            Nothing needs attention right now. New alerts appear here as orders
            age or stock runs low.
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {queueItems.map(({ key, label, count, hint, href, icon: Icon, tone }) => (
              <Link
                key={key}
                href={href}
                className={`${adminCard} flex items-center gap-3 p-3.5 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md`}
              >
                <span
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}
                >
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-content">
                    {label}
                  </span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
                <span className="shrink-0 text-xl font-black tracking-tight text-content">
                  {formatNumber(count)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mt-7">
        <h2 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
          Quick actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Link
            href="/admin/products/new"
            className={`${adminCard} flex items-center gap-3 p-4 text-sm font-semibold text-muted transition hover:border-brand-300 hover:text-brand-700`}
          >
            <PlusCircle size={19} className="text-brand-700 dark:text-brand-300" aria-hidden="true" />
            Add a product
          </Link>
          <Link
            href="/admin/suppliers?new=1"
            className={`${adminCard} flex items-center gap-3 p-4 text-sm font-semibold text-muted transition hover:border-brand-300 hover:text-brand-700`}
          >
            <Store size={19} className="text-brand-700 dark:text-brand-300" aria-hidden="true" />
            Add a supplier
          </Link>
          <Link
            href="/admin/zones"
            className={`${adminCard} flex items-center gap-3 p-4 text-sm font-semibold text-muted transition hover:border-brand-300 hover:text-brand-700`}
          >
            <MapPin size={19} className="text-brand-700 dark:text-brand-300" aria-hidden="true" />
            Manage delivery zones
          </Link>
        </div>
      </section>
    </div>
  );
}
