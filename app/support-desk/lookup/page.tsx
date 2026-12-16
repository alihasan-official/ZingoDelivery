import { ArrowRight, Search, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import { requireSupport } from "@/lib/auth/require-support";
import { adminButton, adminCard, adminInput } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Customer lookup · Zingo Support" };

function sanitizeQuery(input: string): string {
  return input
    .replace(/[^a-zA-Z0-9\s\-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export default async function SupportLookupPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q: rawQuery } = await searchParams;
  const query = sanitizeQuery(rawQuery ?? "");
  const { supabase } = await requireSupport();

  let profiles: Array<{
    id: string;
    full_name: string | null;
    phone: string | null;
    role: string;
    is_active: boolean;
  }> = [];
  let orders: Array<{
    id: string;
    order_number: string;
    customer_name: string;
    customer_phone: string;
    status: string;
    total_payable: number;
    created_at: string;
  }> = [];
  let credits: Array<{
    id: string;
    customer_id: string;
    amount: number;
    reason: string;
    created_at: string;
  }> = [];
  let searchError: string | null = null;

  if (query.length >= 2) {
    const pattern = `%${query}%`;
    const [profilesResult, ordersResult] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, phone, role, is_active")
        .or(`full_name.ilike.${pattern},phone.ilike.${pattern}`)
        .order("full_name", { ascending: true })
        .limit(15),
      supabase
        .from("orders")
        .select("id, order_number, customer_name, customer_phone, status, total_payable, created_at")
        .or(
          `order_number.ilike.${pattern},customer_phone.ilike.${pattern},customer_name.ilike.${pattern}`,
        )
        .order("created_at", { ascending: false })
        .limit(25),
    ]);

    if (profilesResult.error || ordersResult.error) {
      searchError = "Lookup failed. Try a shorter phone number or order code.";
    } else {
      profiles = profilesResult.data ?? [];
      orders = ordersResult.data ?? [];
      const profileIds = profiles.map((profile) => profile.id);
      if (profileIds.length > 0) {
        const { data: creditRows } = await supabase
          .from("store_credits")
          .select("id, customer_id, amount, reason, created_at")
          .in("customer_id", profileIds)
          .order("created_at", { ascending: false })
          .limit(30);
        credits = creditRows ?? [];
      }
    }
  }

  const creditsByCustomer = new Map<string, number>();
  for (const credit of credits) {
    creditsByCustomer.set(
      credit.customer_id,
      (creditsByCustomer.get(credit.customer_id) ?? 0) + Number(credit.amount),
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Support desk"
        title="Customer lookup"
        description="Search by order number, customer phone, name or store credit history."
      />

      <form method="get" className={`${adminCard} flex flex-col gap-2 p-3 sm:flex-row`}>
        <label htmlFor="support-lookup-q" className="sr-only">
          Search customers or orders
        </label>
        <input
          id="support-lookup-q"
          name="q"
          type="search"
          defaultValue={query}
          minLength={2}
          maxLength={80}
          placeholder="Order ZG1001, phone 01XXXXXXXXX or customer name"
          className={`${adminInput} flex-1`}
        />
        <button type="submit" className={adminButton}>
          <Search size={15} aria-hidden="true" />
          Search
        </button>
      </form>

      {searchError && (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {searchError}
        </p>
      )}

      {query.length === 1 && (
        <p className="mt-4 text-sm text-muted">Type at least 2 characters to search.</p>
      )}

      {query.length >= 2 && !searchError && profiles.length === 0 && orders.length === 0 && (
        <div className={`${adminCard} mt-4 p-8 text-center`}>
          <UserRound size={26} className="mx-auto text-subtle" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-content">No matches for “{query}”</p>
          <p className="mt-1 text-xs text-muted">Check the phone number or try part of the order number.</p>
        </div>
      )}

      {profiles.length > 0 && (
        <section className={`${adminCard} mt-4 p-4 sm:p-5`}>
          <h2 className="text-sm font-black uppercase tracking-wide text-muted">
            Customer accounts ({profiles.length})
          </h2>
          <ul className="mt-3 divide-y divide-line">
            {profiles.map((profile) => (
              <li key={profile.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-content">
                    {profile.full_name?.trim() || "Unnamed account"}
                  </span>
                  <span className="block text-[11px] text-muted">
                    {profile.phone || "No phone"} · {profile.role}
                    {!profile.is_active ? " · inactive" : ""}
                  </span>
                </span>
                <StatusPill tone={profile.role === "customer" ? "slate" : "brand"}>
                  {profile.role}
                </StatusPill>
                {(creditsByCustomer.get(profile.id) ?? 0) > 0 && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    Credits {formatBdt(creditsByCustomer.get(profile.id) ?? 0)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {orders.length > 0 && (
        <section className={`${adminCard} mt-4 p-4 sm:p-5`}>
          <h2 className="text-sm font-black uppercase tracking-wide text-muted">
            Orders ({orders.length})
          </h2>
          <ul className="mt-3 divide-y divide-line">
            {orders.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/support-desk/orders/${order.id}`}
                  className="flex flex-wrap items-center gap-3 py-3 text-sm transition hover:text-brand-700 dark:hover:text-brand-300"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-content">{order.order_number}</span>
                    <span className="block text-[11px] text-muted">
                      {order.customer_name} · {order.customer_phone} · {formatDhakaDateTime(order.created_at)}
                    </span>
                  </span>
                  <span className="text-xs font-bold tabular-nums text-content">
                    {formatBdt(Number(order.total_payable))}
                  </span>
                  <StatusPill tone={order.status === "delivered" ? "emerald" : order.status === "cancelled" ? "red" : "brand"}>
                    {order.status.replace(/_/g, " ")}
                  </StatusPill>
                  <ArrowRight size={14} className="text-subtle" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
