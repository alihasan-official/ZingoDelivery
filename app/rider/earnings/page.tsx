import { ArrowLeft, Banknote, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import AvailabilityToggle from "@/components/rider/AvailabilityToggle";
import DepositRequestForm from "@/components/rider/DepositRequestForm";
import { requireRider } from "@/lib/auth/require-rider";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";
import type { Json } from "@/types/database";

export const metadata: Metadata = { title: "Earnings · Zingo Rider" };

type Period = { count: number; earnings: number };
type RecentDelivery = {
  order_number: string;
  earnings: number;
  collected: number;
  delivered_at: string;
};

function isObject(
  value: Json | undefined,
): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: Json | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function parsePeriod(value: Json | undefined): Period {
  if (!isObject(value)) return { count: 0, earnings: 0 };
  return { count: num(value.count), earnings: num(value.earnings) };
}

function parseRecent(value: Json | undefined): RecentDelivery[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isObject(entry)) return [];
    return [
      {
        order_number: typeof entry.order_number === "string" ? entry.order_number : "Order",
        earnings: num(entry.earnings),
        collected: num(entry.collected),
        delivered_at:
          typeof entry.delivered_at === "string" ? entry.delivered_at : "",
      },
    ];
  });
}

const REQUEST_STATUS: Record<string, string> = {
  pending: "Waiting for admin",
  approved: "Verified",
  rejected: "Not verified",
};

export default async function RiderEarningsPage() {
  const { supabase, user, profile } = await requireRider();

  const [summaryResult, requestsResult] = await Promise.all([
    supabase.rpc("get_rider_earnings_summary"),
    supabase
      .from("cod_deposit_requests")
      .select("*")
      .eq("rider_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const summaryData: Json | undefined = summaryResult.data ?? undefined;
  const summary = isObject(summaryData) ? summaryData : null;
  const today = parsePeriod(summary?.today);
  const yesterday = parsePeriod(summary?.yesterday);
  const last7 = parsePeriod(summary?.last7);
  const last30 = parsePeriod(summary?.last30);
  const pendingCash = num(summary?.pending_cash);
  const depositedTotal = num(summary?.deposited_total);
  const recent = parseRecent(summary?.recent);
  const requests = requestsResult.data ?? [];

  const periods = [
    { label: "Today", ...today },
    { label: "Last 7 days", ...last7 },
    { label: "Last 30 days", ...last30 },
  ];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 pb-16">
      <Link
        href="/rider"
        className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-brand-700"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        All deliveries
      </Link>

      <h1 className="mt-2 flex items-center gap-2 text-2xl font-black tracking-tight text-content">
        <Wallet size={22} className="text-brand-600" aria-hidden="true" />
        Earnings &amp; cash
      </h1>
      <p className="mt-1 text-sm text-muted">
        Your payout per delivered order, and the COD cash still with you.
      </p>

      <div className="mt-4">
        <AvailabilityToggle available={profile.is_available !== false} />
      </div>

      {summaryResult.error && (
        <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900" role="alert">
          Earnings summary is not available yet. It appears once the latest
          database update is applied — your deliveries are unaffected.
        </p>
      )}

      {requestsResult.error && (
        <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900" role="alert">
          Your recent deposit requests could not be loaded. Refresh to see
          their status before submitting another deposit.
        </p>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        {periods.map((period) => (
          <div
            key={period.label}
            className="rounded-2xl border border-line bg-surface p-3 shadow-sm"
          >
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
              {period.label}
            </p>
            <p className="mt-1 text-lg font-black tracking-tight text-emerald-700 sm:text-xl">
              {formatBdt(period.earnings)}
            </p>
            <p className="text-[11px] text-muted">
              {formatNumber(period.count)} deliver
              {period.count === 1 ? "y" : "ies"}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-sm">
        <p className="min-w-0 font-medium text-muted">
          Yesterday{" "}
          <strong className="text-content">{formatBdt(yesterday.earnings)}</strong>
          {" · "}
          {formatNumber(yesterday.count)} deliver{yesterday.count === 1 ? "y" : "ies"}
        </p>
        <p
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${
            today.earnings > yesterday.earnings
              ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900"
              : today.earnings < yesterday.earnings
                ? "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900"
                : "bg-surface-2 text-muted ring-line"
          }`}
        >
          {today.earnings > yesterday.earnings
            ? `+${formatBdt(today.earnings - yesterday.earnings)} vs yesterday`
            : today.earnings < yesterday.earnings
              ? `−${formatBdt(yesterday.earnings - today.earnings)} vs yesterday`
              : "Same as yesterday"}
        </p>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-700">
            <Banknote size={13} aria-hidden="true" />
            Cash still with you
          </p>
          <p className="mt-1 text-2xl font-black text-amber-900">
            {formatBdt(pendingCash)}
          </p>
          <p className="text-[11px] text-amber-800">
            Total deposited so far: {formatBdt(depositedTotal)}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            COD cash limit
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Deposit before claiming more orders. After handing cash to admin,
            send a verification request below.
          </p>
        </div>
      </div>

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <h2 className="text-sm font-black text-content">I deposited cash</h2>
        <DepositRequestForm pendingCash={pendingCash} />

        {requests.length > 0 && (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {requests.map((request) => (
              <li key={request.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span>
                  <span className="font-bold text-content">
                    {formatBdt(Number(request.amount))}
                  </span>
                  <span className="block text-[11px] text-muted">
                    {formatDhakaDateTime(request.created_at)}
                    {request.note ? ` · ${request.note}` : ""}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    request.status === "approved"
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900"
                      : request.status === "rejected"
                        ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900"
                        : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900"
                  }`}
                >
                  {REQUEST_STATUS[request.status] ?? request.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
          Recent deliveries &amp; payouts
        </h2>
        {recent.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            No delivered orders yet. Completed payouts will list here.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {recent.map((delivery, index) => (
              <li key={`${delivery.order_number}-${index}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-bold text-content">
                    {delivery.order_number}
                  </span>
                  <span className="block text-[11px] text-muted">
                    {delivery.delivered_at
                      ? formatDhakaDateTime(delivery.delivered_at)
                      : ""}
                    {" · collected "}
                    {formatBdt(delivery.collected)}
                  </span>
                </span>
                <span className="shrink-0 font-black text-emerald-700">
                  +{formatBdt(delivery.earnings)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
