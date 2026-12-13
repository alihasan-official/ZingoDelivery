import type { Metadata } from "next";

import AvailabilityToggle from "@/components/rider/AvailabilityToggle";
import EarningsView, {
  type DailyEarning,
  type DepositRequestRow,
} from "@/components/rider/EarningsView";
import { requireRider } from "@/lib/auth/require-rider";
import {
  addDaysIso,
  formatBdt,
  formatNumber,
  startOfTodayDhakaIso,
} from "@/lib/utils/format";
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

function parseRating(value: Json | undefined): {
  avg: number | null;
  count: number;
} {
  if (!isObject(value)) return { avg: null, count: 0 };
  const raw = value.rating_avg;
  const avg =
    typeof raw === "number" && Number.isFinite(raw) ? raw : null;
  return { avg, count: Math.round(num(value.rating_count)) };
}

/** YYYY-MM-DD key for an instant in Asia/Dhaka (UTC+6, no DST). */
function dhakaDayKey(instant: Date): string {
  const shifted = new Date(instant.getTime() + 6 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  timeZone: "Asia/Dhaka",
});
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Dhaka",
});

function buildDailySeries(
  rows: { rider_cost: number; delivered_at: string | null }[],
): DailyEarning[] {
  const todayStart = startOfTodayDhakaIso();
  const byKey = new Map<string, { earnings: number; count: number }>();

  for (const row of rows) {
    if (!row.delivered_at) continue;
    const key = dhakaDayKey(new Date(row.delivered_at));
    const existing = byKey.get(key) ?? { earnings: 0, count: 0 };
    existing.earnings += Number(row.rider_cost) || 0;
    existing.count += 1;
    byKey.set(key, existing);
  }

  const days: DailyEarning[] = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const dayStart = new Date(addDaysIso(todayStart, -offset));
    const key = dhakaDayKey(dayStart);
    const bucket = byKey.get(key) ?? { earnings: 0, count: 0 };
    days.push({
      key,
      dayLabel: WEEKDAY.format(dayStart),
      dateLabel: DAY_MONTH.format(dayStart),
      earnings: bucket.earnings,
      count: bucket.count,
      isToday: offset === 0,
    });
  }

  return days;
}

export default async function RiderEarningsPage() {
  const { supabase, user, profile } = await requireRider();

  const sinceIso = addDaysIso(startOfTodayDhakaIso(), -29);

  const [summaryResult, requestsResult, statsResult, dailyResult] =
    await Promise.all([
      supabase.rpc("get_rider_earnings_summary"),
      supabase
        .from("cod_deposit_requests")
        .select("id, amount, status, note, created_at")
        .eq("rider_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase.rpc("get_rider_stats"),
      supabase
        .from("orders")
        .select("rider_cost, delivered_at")
        .eq("rider_id", user.id)
        .eq("status", "delivered")
        .gte("delivered_at", sinceIso)
        .order("delivered_at", { ascending: true })
        .limit(500),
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
  const rating = parseRating(
    (statsResult.data ?? undefined) as Json | undefined,
  );

  const requests: DepositRequestRow[] = (requestsResult.data ?? []).map(
    (request) => ({
      id: request.id,
      amount: Number(request.amount),
      status: request.status,
      note: request.note,
      created_at: request.created_at,
    }),
  );

  // Prefer the direct 30-day query for the chart; fall back to the RPC's
  // recent list if the query is unavailable.
  const dailyRows = dailyResult.error
    ? recent.map((delivery) => ({
        rider_cost: delivery.earnings,
        delivered_at: delivery.delivered_at || null,
      }))
    : (dailyResult.data ?? []);
  const daily = buildDailySeries(dailyRows);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-4">
      <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-600">
        Rider wallet
      </p>
      <h1 className="mt-1 text-2xl font-black tracking-tight text-content sm:text-3xl">
        Earnings
      </h1>
      <p className="mt-1 text-sm text-muted">
        Your payout per delivered order, and the COD cash still with you.
      </p>

      <div className="mt-4">
        <AvailabilityToggle available={profile.is_available !== false} />
      </div>

      {summaryResult.error && (
        <p
          className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          role="alert"
        >
          Earnings summary is not available yet. It appears once the latest
          database update is applied — your deliveries are unaffected.
        </p>
      )}

      {requestsResult.error && (
        <p
          className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          role="alert"
        >
          Your recent deposit requests could not be loaded. Refresh to see
          their status before submitting another deposit.
        </p>
      )}

      <EarningsView
        today={today}
        yesterday={yesterday}
        last7={last7}
        last30={last30}
        daily={daily}
        recent={recent}
        pendingCash={pendingCash}
        depositedTotal={depositedTotal}
        ratingAvg={rating.avg}
        ratingCount={rating.count}
        requests={requests}
      />

      <p className="mt-4 text-center text-[11px] leading-relaxed text-subtle">
        Earnings use the rider payout saved on each delivered order (
        {formatNumber(today.count)} today · {formatBdt(today.earnings)}).
        Online time is measured on this device while the panel is open.
      </p>
    </main>
  );
}
