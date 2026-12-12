import { CheckCircle2, ClipboardList, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { reviewDepositRequest } from "@/app/admin/cod/actions";
import CodReconcileForm from "@/components/admin/cod/CodReconcileForm";
import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminButtonSecondary, adminCard } from "@/lib/ui/admin";
import { formatBdt, formatDhakaDateTime } from "@/lib/utils/format";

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

export default async function AdminCodPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const filter = parseFilter(status);
  const { supabase } = await requireAdmin();

  const ledgerResult = await supabase
    .from("cod_ledger")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  const allRows = ledgerResult.data ?? [];

  const orderIds = [...new Set(allRows.map((row) => row.order_id))];
  const riderIds = [
    ...new Set(
      allRows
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
    ledgerResult.error ?? ordersResult.error ?? ridersResult.error;

  const pendingRows = allRows.filter(
    (row) => row.status === "pending_deposit",
  );
  const reconciledRows = allRows.filter((row) => row.status === "reconciled");

  const pendingCash = pendingRows.reduce(
    (sum, row) =>
      sum + Math.max(0, Number(row.collected_amount) - Number(row.deposited_amount)),
    0,
  );

  const depositedTotal = allRows.reduce(
    (sum, row) => sum + Number(row.deposited_amount),
    0,
  );

  const rows =
    filter === "all"
      ? allRows
      : allRows.filter((row) => row.status === filter);

  const { data: depositRequests } = await supabase
    .from("cod_deposit_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(20);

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
  const pendingRequests = (depositRequests ?? []).filter(
    (request) => request.status === "pending",
  );

  const tabs: { value: Filter; label: string; count: number }[] = [
    { value: "all", label: "All entries", count: allRows.length },
    {
      value: "pending_deposit",
      label: "Awaiting deposit",
      count: pendingRows.length,
    },
    {
      value: "reconciled",
      label: "Reconciled",
      count: reconciledRows.length,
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
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          The COD ledger could not be fully loaded. Refresh to retry.
        </p>
      )}

      {pendingRequests.length > 0 && (
        <section className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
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
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 shadow-sm"
              >
                <span className="min-w-0 text-sm">
                  <strong className="text-slate-900">
                    {formatBdt(Number(request.amount))}
                  </strong>{" "}
                  <span className="text-slate-600">
                    · {riderLabel(depositRiderById.get(request.rider_id)?.full_name, depositRiderById.get(request.rider_id)?.phone, request.rider_id)}
                  </span>
                  <span className="block text-[11px] text-slate-500">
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
                      className="inline-flex min-h-9 items-center rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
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
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Pending rider cash
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-red-700">
            {formatBdt(pendingCash)}
          </p>
          <p className="text-xs text-slate-500">
            {pendingRows.length} open entr{pendingRows.length === 1 ? "y" : "ies"}
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Deposited to date
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-emerald-700">
            {formatBdt(depositedTotal)}
          </p>
          <p className="text-xs text-slate-500">
            Across every reconciled and partial deposit
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Fully reconciled
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-slate-900">
            {reconciledRows.length}
          </p>
          <p className="text-xs text-slate-500">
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
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700"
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
            className="mx-auto text-slate-400"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            {filter === "all"
              ? "No COD collections yet"
              : "Nothing in this bucket"}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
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
                          className="text-sm font-black tracking-tight text-slate-900 hover:text-brand-700"
                        >
                          {order.order_number}
                        </Link>
                      ) : (
                        <span className="text-sm font-black text-slate-900">
                          Order removed
                        </span>
                      )}
                      <StatusPill tone={isOpen ? "amber" : "emerald"}>
                        {isOpen ? "Awaiting deposit" : "Reconciled"}
                      </StatusPill>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {order?.customer_name ?? "Customer"} ·{" "}
                      {riderLabel(rider?.full_name, rider?.phone, row.rider_id)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Collected {formatDhakaDateTime(row.created_at)}
                      {row.reconciled_at &&
                        ` · Reconciled ${formatDhakaDateTime(row.reconciled_at)}`}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Outstanding
                    </p>
                    <p className="text-lg font-black text-slate-900">
                      {formatBdt(outstanding)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-slate-50 px-2.5 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Expected
                    </p>
                    <p className="text-sm font-bold text-slate-900">
                      {formatBdt(Number(row.expected_amount))}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-2.5 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Collected
                    </p>
                    <p className="text-sm font-bold text-slate-900">
                      {formatBdt(Number(row.collected_amount))}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-2.5 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Deposited
                    </p>
                    <p className="text-sm font-bold text-slate-900">
                      {formatBdt(Number(row.deposited_amount))}
                    </p>
                  </div>
                </div>

                {isOpen ? (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <CodReconcileForm
                      ledgerId={row.id}
                      outstanding={outstanding}
                    />
                  </div>
                ) : (
                  <p className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    Cash fully handed over and reconciled.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
