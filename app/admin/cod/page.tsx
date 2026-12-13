import { CheckCircle2, ClipboardList, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { reviewDepositRequest } from "@/app/admin/cod/actions";
import CodReconcileForm from "@/components/admin/cod/CodReconcileForm";
import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminButtonSecondary, adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "COD desk · Zingo Admin" };

type Filter = "all" | "pending_deposit" | "reconciled";

function parseFilter(value: string | undefined): Filter {
  return value === "pending_deposit" || value === "reconciled"
    ? value
    : "all";
}

function riderLabel(
  fullName: string | null | undefined,
  phone: string | null | undefined,
  id: string | null,
): string {
  if (!id) {
    return "Unassigned";
  }

  return fullName?.trim() || phone?.trim() || `Rider ${id.slice(0, 8)}`;
}

const PAGE_SIZE = 50;

export default async function AdminCodPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { status, page: pageParam } = await searchParams;
  const filter = parseFilter(status);
  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const { supabase } = await requireAdmin();

  // Exact counts + money totals (paged lightweight scan) instead of a
  // capped 500-row fetch undercounting pending cash.
  const countFor = async (value: Filter) => {
    let query = supabase
      .from("cod_ledger")
      .select("*", { count: "exact", head: true });
    if (value !== "all") query = query.eq("status", value);
    return query;
  };
  const [allCountResult, pendingCountResult, reconciledCountResult] =
    await Promise.all([
      countFor("all"),
      countFor("pending_deposit"),
      countFor("reconciled"),
    ]);
  const counts: Record<Filter, number> = {
    all: allCountResult.count ?? 0,
    pending_deposit: pendingCountResult.count ?? 0,
    reconciled: reconciledCountResult.count ?? 0,
  };
  const countsError =
    allCountResult.error ?? pendingCountResult.error ?? reconciledCountResult.error;

  let pendingCash = 0;
  let depositedTotal = 0;
  let sumsError: string | null = null;
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("cod_ledger")
      .select("status, collected_amount, deposited_amount")
      .range(offset, offset + 999);
    if (error) {
      sumsError = error.message;
      break;
    }
    for (const row of data ?? []) {
      depositedTotal += Number(row.deposited_amount);
      if (row.status === "pending_deposit") {
        pendingCash += Math.max(
          0,
          Number(row.collected_amount) - Number(row.deposited_amount),
        );
      }
    }
    if (!data || data.length < 1000) break;
  }

  // Rendered page: server-side status filter + range pagination.
  let pageQuery = supabase
    .from("cod_ledger")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });
  if (filter !== "all") pageQuery = pageQuery.eq("status", filter);
  const {
    data: rowsData,
    count: totalCount,
    error: pageError,
  } = await pageQuery.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const rows = rowsData ?? [];
  const totalPages = Math.max(1, Math.ceil((totalCount ?? 0) / PAGE_SIZE));

  const orderIds = [...new Set(rows.map((row) => row.order_id))];
  const riderIds = [
    ...new Set(
      rows
        .map((row) => row.rider_id)
        .filter((value): value is string => typeof value === "string"),
    ),
  ];

  const [ordersResult, ridersResult] = await Promise.all([
    orderIds.length > 0
      ? supabase
          .from("orders")
          .select("id, order_number, customer_name, status, total_payable")
          .in("id", orderIds)
      : Promise.resolve({ data: [], error: null }),
    riderIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name, phone")
          .in("id", riderIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const orderById = new Map(
    (ordersResult.data ?? []).map((order) => [order.id, order]),
  );
  const riderById = new Map(
    (ridersResult.data ?? []).map((rider) => [rider.id, rider]),
  );

  const loadError =
    countsError ??
    sumsError ??
    pageError ??
    ordersResult.error ??
    ridersResult.error;

  const hrefForPage = (target: number): string => {
    const params = new URLSearchParams();
    if (filter !== "all") params.set("status", filter);
    if (target > 1) params.set("page", String(target));
    const queryString = params.toString();
    return queryString ? `/admin/cod?${queryString}` : "/admin/cod";
  };

  const { data: depositRequests } = await supabase
    .from("cod_deposit_requests")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(50);

  const depositRiderIds = [
    ...new Set((depositRequests ?? []).map((request) => request.rider_id)),
  ];
  const { data: depositRiders } =
    depositRiderIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name, phone")
          .in("id", depositRiderIds)
      : { data: [] };
  const depositRiderById = new Map(
    (depositRiders ?? []).map((rider) => [rider.id, rider]),
  );
  const pendingRequests = depositRequests ?? [];

  const tabs: { value: Filter; label: string; count: number }[] = [
    { value: "all", label: "All entries", count: counts.all },
    {
      value: "pending_deposit",
      label: "Awaiting deposit",
      count: counts.pending_deposit,
    },
    {
      value: "reconciled",
      label: "Reconciled",
      count: counts.reconciled,
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Cash control"
        title="COD desk"
        description="Match the cash riders collect against what they hand over."
        action={
          <Link href="/admin/riders" className={adminButtonSecondary}>
            <ClipboardList size={15} aria-hidden="true" />
            Riders
          </Link>
        }
      />

      {loadError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900"
        >
          The COD ledger could not be fully loaded. Refresh to retry.
        </p>
      )}

      {pendingRequests.length > 0 && (
        <section className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40">
          <h2 className="text-sm font-black text-amber-900">
            Deposit verifications waiting ({pendingRequests.length})
          </h2>
          <p className="mt-0.5 text-xs text-amber-800">
            Riders say they handed over this cash. Verify, then record the
            deposit on the ledger entry below.
          </p>
          <ul className="mt-3 space-y-2">
            {pendingRequests.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2.5 shadow-sm"
              >
                <span className="min-w-0 text-sm">
                  <strong className="text-content">
                    {formatBdt(Number(request.amount))}
                  </strong>{" "}
                  <span className="text-muted">
                    · {riderLabel(depositRiderById.get(request.rider_id)?.full_name, depositRiderById.get(request.rider_id)?.phone, request.rider_id)}
                  </span>
                  <span className="block text-[11px] text-muted">
                    {formatDhakaDateTime(request.created_at)}
                    {request.note ? ` · ${request.note}` : ""}
                  </span>
                </span>
                <span className="flex gap-2">
                  <form action={reviewDepositRequest}>
                    <input type="hidden" name="request_id" value={request.id} />
                    <input type="hidden" name="decision" value="approved" />
                    <button
                      type="submit"
                      title="Confirm the rider handed over this cash. This verifies the claim only — record the deposit on the ledger entry below."
                      className="inline-flex min-h-9 items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      Verified
                    </button>
                  </form>
                  <form action={reviewDepositRequest}>
                    <input type="hidden" name="request_id" value={request.id} />
                    <input type="hidden" name="decision" value="rejected" />
                    <button
                      type="submit"
                      className="inline-flex min-h-9 items-center rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900 dark:hover:bg-red-900/50"
                    >
                      Reject
                    </button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Pending rider cash
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-red-700">
            {formatBdt(pendingCash)}
          </p>
          <p className="text-xs text-muted">
            {counts.pending_deposit} open entr{counts.pending_deposit === 1 ? "y" : "ies"}
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Deposited to date
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-emerald-700">
            {formatBdt(depositedTotal)}
          </p>
          <p className="text-xs text-muted">
            Across every reconciled and partial deposit
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Fully reconciled
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-content">
            {counts.reconciled}
          </p>
          <p className="text-xs text-muted">
            Orders with cash closed out
          </p>
        </div>
      </div>

      <div className="mt-5 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => {
          const active = filter === tab.value;
          const href =
            tab.value === "all"
              ? "/admin/cod"
              : `/admin/cod?status=${tab.value}`;

          return (
            <Link
              key={tab.value}
              href={href}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-content bg-content text-canvas"
                  : "border-line bg-surface text-muted hover:border-brand-300 hover:text-brand-700 dark:border-brand-900"
              }`}
            >
              {tab.label} · {tab.count}
            </Link>
          );
        })}
      </div>

      {rows.length === 0 ? (
        <div className={`${adminCard} mt-3 px-6 py-14 text-center`}>
          <Wallet
            size={30}
            className="mx-auto text-subtle"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-content">
            {filter === "all"
              ? "No COD collections yet"
              : "Nothing in this bucket"}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            Ledger entries appear when a rider confirms delivery and collects
            cash from the customer.
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((row) => {
            const order = orderById.get(row.order_id);
            const rider = row.rider_id
              ? riderById.get(row.rider_id)
              : undefined;
            const outstanding = Math.max(
              0,
              Number(row.collected_amount) - Number(row.deposited_amount),
            );
            const isOpen = row.status === "pending_deposit";

            return (
              <li key={row.id} className={`${adminCard} p-4`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {order ? (
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="text-sm font-black tracking-tight text-content hover:text-brand-700"
                        >
                          {order.order_number}
                        </Link>
                      ) : (
                        <span className="text-sm font-black text-content">
                          Order removed
                        </span>
                      )}
                      <StatusPill tone={isOpen ? "amber" : "emerald"}>
                        {isOpen ? "Awaiting deposit" : "Reconciled"}
                      </StatusPill>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {order?.customer_name ?? "Customer"} ·{" "}
                      {riderLabel(rider?.full_name, rider?.phone, row.rider_id)}
                    </p>
                    <p className="text-[11px] text-subtle">
                      Collected {formatDhakaDateTime(row.created_at)}
                      {row.reconciled_at &&
                        ` · Reconciled ${formatDhakaDateTime(row.reconciled_at)}`}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Outstanding
                    </p>
                    <p className="text-lg font-black text-content">
                      {formatBdt(outstanding)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-surface-2 px-2.5 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Expected
                    </p>
                    <p className="text-sm font-bold text-content">
                      {formatBdt(Number(row.expected_amount))}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-2 px-2.5 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Collected
                    </p>
                    <p className="text-sm font-bold text-content">
                      {formatBdt(Number(row.collected_amount))}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-2 px-2.5 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                      Deposited
                    </p>
                    <p className="text-sm font-bold text-content">
                      {formatBdt(Number(row.deposited_amount))}
                    </p>
                  </div>
                </div>

                {isOpen ? (
                  <div className="mt-3 border-t border-line pt-3">
                    <CodReconcileForm
                      ledgerId={row.id}
                      outstanding={outstanding}
                    />
                  </div>
                ) : (
                  <p className="mt-3 flex items-center gap-1.5 border-t border-line pt-2 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    Cash fully handed over and reconciled.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 && (
        <nav
          aria-label="COD ledger pages"
          className="mt-5 flex items-center justify-between gap-3"
        >
          <p className="text-xs text-muted">
            Page {page} of {totalPages} · {formatNumber(totalCount ?? 0)} entries
          </p>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link href={hrefForPage(page - 1)} className={adminButtonSecondary}>
                Previous
              </Link>
            ) : (
              <span className="inline-flex cursor-not-allowed items-center rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-subtle">
                Previous
              </span>
            )}
            {page < totalPages ? (
              <Link href={hrefForPage(page + 1)} className={adminButtonSecondary}>
                Next
              </Link>
            ) : (
              <span className="inline-flex cursor-not-allowed items-center rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-subtle">
                Next
              </span>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
