"use client";

import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Bike,
  Minus,
  Star,
} from "lucide-react";
import { useState } from "react";

import DepositRequestForm from "@/components/rider/DepositRequestForm";
import OnlineTimeStat from "@/components/rider/OnlineTimeStat";
import { formatBdt, formatDhakaDateTime, formatNumber } from "@/lib/utils/format";

export type EarningsPeriod = { count: number; earnings: number };

export type DailyEarning = {
  key: string;
  dayLabel: string;
  dateLabel: string;
  earnings: number;
  count: number;
  isToday: boolean;
};

export type RecentDeliveryRow = {
  order_number: string;
  earnings: number;
  collected: number;
  delivered_at: string;
};

export type DepositRequestRow = {
  id: string;
  amount: number;
  status: string;
  note: string | null;
  created_at: string;
};

type TabKey = "today" | "week" | "month";

const TABS: { key: TabKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
];

const REQUEST_STATUS: Record<string, string> = {
  pending: "Waiting for admin",
  approved: "Verified",
  rejected: "Not verified",
};

function requestTone(status: string): string {
  if (status === "approved") {
    return "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900";
  }
  if (status === "rejected") {
    return "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900";
  }
  return "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900";
}

export default function EarningsView({
  today,
  yesterday,
  last7,
  last30,
  daily,
  recent,
  pendingCash,
  depositedTotal,
  ratingAvg,
  ratingCount,
  requests,
}: {
  today: EarningsPeriod;
  yesterday: EarningsPeriod;
  last7: EarningsPeriod;
  last30: EarningsPeriod;
  daily: DailyEarning[];
  recent: RecentDeliveryRow[];
  pendingCash: number;
  depositedTotal: number;
  ratingAvg: number | null;
  ratingCount: number;
  requests: DepositRequestRow[];
}) {
  const [tab, setTab] = useState<TabKey>("today");

  const periodByTab: Record<TabKey, EarningsPeriod> = {
    today,
    week: last7,
    month: last30,
  };
  const period = periodByTab[tab];
  const chartDays = tab === "month" ? daily : daily.slice(-7);
  const chartMax = Math.max(1, ...chartDays.map((day) => day.earnings));
  const chartCaption =
    tab === "month"
      ? "Last 30 days"
      : tab === "week"
        ? "Last 7 days"
        : "Last 7 days · today highlighted";

  const delta = today.earnings - yesterday.earnings;

  return (
    <div>
      <div
        role="tablist"
        aria-label="Earnings period"
        className="mt-4 grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface p-1 shadow-sm"
      >
        {TABS.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={`min-h-10 rounded-xl px-2 py-2 text-xs font-black transition ${
                active
                  ? "bg-brand-700 text-white shadow-sm"
                  : "text-muted hover:bg-surface-2 hover:text-content"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <section className="mt-3 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700 p-4 text-white shadow-glow sm:p-5">
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-brand-200">
          {tab === "today"
            ? "Earned today"
            : tab === "week"
              ? "Earned this week"
              : "Earned this month"}
        </p>
        <p className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">
          {formatBdt(period.earnings)}
        </p>
        <p className="mt-0.5 text-xs text-brand-100">
          From {formatNumber(period.count)} completed deliver
          {period.count === 1 ? "y" : "ies"}
          {tab === "today" && (
            <>
              {" · Yesterday "}
              <span className="font-bold text-white">
                {formatBdt(yesterday.earnings)}
              </span>
            </>
          )}
        </p>

        <div className="mt-4 border-t border-white/15 pt-3">
          <div className="flex items-end justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wide text-brand-200">
              {chartCaption}
            </p>
            <p className="text-[10px] text-brand-200">
              Peak {formatBdt(chartMax)}
            </p>
          </div>
          <div
            className="mt-2 flex h-24 items-end gap-1"
            role="img"
            aria-label={`Earnings chart, ${chartCaption}: ${chartDays
              .map((day) => `${day.dateLabel} ${formatBdt(day.earnings)}`)
              .join(", ")}`}
          >
            {chartDays.map((day) => {
              const heightPct =
                day.earnings > 0
                  ? Math.max(8, Math.round((day.earnings / chartMax) * 100))
                  : 3;
              return (
                <div
                  key={day.key}
                  className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1"
                  title={`${day.dateLabel}: ${formatBdt(day.earnings)} (${formatNumber(day.count)} deliveries)`}
                >
                  <span
                    className={`w-full max-w-6 rounded-t-md transition-all duration-500 ${
                      day.isToday
                        ? "bg-amber-300"
                        : day.earnings > 0
                          ? "bg-white/85"
                          : "bg-white/20"
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span
                    className={`text-[9px] font-bold leading-none ${
                      day.isToday ? "text-amber-200" : "text-brand-200"
                    }`}
                  >
                    {tab === "month"
                      ? day.key.slice(8, 10)
                      : day.dayLabel.slice(0, 2)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-muted">
            <Bike size={11} aria-hidden="true" />
            Deliveries
          </p>
          <p className="mt-1 text-lg font-black tracking-tight text-content">
            {formatNumber(period.count)}
          </p>
          <p className="text-[10px] text-subtle">
            {tab === "today" ? "Today" : tab === "week" ? "This week" : "This month"}
          </p>
        </div>

        <OnlineTimeStat />

        <div className="rounded-2xl border border-line bg-surface p-3 shadow-sm">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-muted">
            <Star size={11} aria-hidden="true" className="fill-amber-400 text-amber-400" />
            Rating
          </p>
          <p className="mt-1 text-lg font-black tracking-tight text-content">
            {ratingAvg === null ? "—" : ratingAvg.toFixed(1)}
            {ratingAvg !== null && (
              <span className="ml-0.5 text-xs font-bold text-subtle">/5</span>
            )}
          </p>
          <p className="text-[10px] text-subtle">
            {ratingCount > 0
              ? `${formatNumber(ratingCount)} rating${ratingCount === 1 ? "" : "s"}`
              : "No ratings yet"}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-sm">
        <p className="min-w-0 text-xs text-muted">
          Yesterday{" "}
          <strong className="text-content">{formatBdt(yesterday.earnings)}</strong>
          {" · "}
          {formatNumber(yesterday.count)} deliver{yesterday.count === 1 ? "y" : "ies"}
        </p>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black ring-1 ring-inset ${
            delta > 0
              ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900"
              : delta < 0
                ? "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900"
                : "bg-surface-2 text-muted ring-line"
          }`}
        >
          {delta > 0 ? (
            <ArrowUpRight size={12} aria-hidden="true" />
          ) : delta < 0 ? (
            <ArrowDownRight size={12} aria-hidden="true" />
          ) : (
            <Minus size={12} aria-hidden="true" />
          )}
          {delta > 0
            ? `+${formatBdt(delta)}`
            : delta < 0
              ? `−${formatBdt(Math.abs(delta))}`
              : "Same"}
        </span>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-4 dark:border-amber-900 dark:from-amber-950/50 dark:to-surface">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            <Banknote size={13} aria-hidden="true" />
            Cash still with you
          </p>
          <p className="mt-1 text-2xl font-black text-amber-900 dark:text-amber-200">
            {formatBdt(pendingCash)}
          </p>
          <p className="text-[11px] text-amber-800 dark:text-amber-300/80">
            Total deposited so far: {formatBdt(depositedTotal)}
          </p>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            COD cash limit
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Deposit before accepting more orders. After handing cash to admin,
            send a verification request below.
          </p>
        </div>
      </div>

      <section
        id="deposit"
        className="mt-4 scroll-mt-24 rounded-3xl border border-line bg-surface p-4 shadow-soft"
      >
        <h2 className="text-base font-black tracking-tight text-content">
          I deposited cash
        </h2>
        <p className="mt-0.5 text-xs text-muted">
          Handed cash to the admin team? Request verification so your limit
          frees up.
        </p>
        <DepositRequestForm pendingCash={pendingCash} />

        {requests.length > 0 && (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {requests.map((request) => (
              <li
                key={request.id}
                className="flex items-center justify-between gap-3 py-2.5 text-sm"
              >
                <span className="min-w-0">
                  <span className="font-bold text-content">
                    {formatBdt(request.amount)}
                  </span>
                  <span className="block truncate text-[11px] text-muted">
                    {formatDhakaDateTime(request.created_at)}
                    {request.note ? ` · ${request.note}` : ""}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${requestTone(request.status)}`}
                >
                  {REQUEST_STATUS[request.status] ?? request.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-4 rounded-3xl border border-line bg-surface p-4 shadow-soft">
        <h2 className="text-sm font-black tracking-tight text-content">
          Recent activity
        </h2>
        {recent.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No delivered orders yet. Completed payouts will list here.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {recent.map((delivery, index) => (
              <li
                key={`${delivery.order_number}-${index}`}
                className="flex items-center gap-3 py-2.5"
              >
                <span
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                  aria-hidden="true"
                >
                  <Bike size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-content">
                    {delivery.order_number}
                  </span>
                  <span className="block truncate text-[11px] text-muted">
                    {delivery.delivered_at
                      ? formatDhakaDateTime(delivery.delivered_at)
                      : ""}
                    {" · collected "}
                    {formatBdt(delivery.collected)}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-black text-emerald-700 dark:text-emerald-300">
                  +{formatBdt(delivery.earnings)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
