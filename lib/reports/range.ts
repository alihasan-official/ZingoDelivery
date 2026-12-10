import {
  addDaysIso,
  dhakaDateStartIso,
  startOfTodayDhakaIso,
} from "@/lib/utils/format";

export type ReportRangeKey = "today" | "7d" | "30d" | "custom";

export type ResolvedReportRange = {
  key: ReportRangeKey;
  label: string;
  /** Inclusive lower bound on delivered_at. */
  fromIso: string;
  /** Exclusive upper bound on delivered_at. */
  toIso: string;
  fromDate: string | null;
  toDate: string | null;
  /** True when a custom range was submitted but was invalid or empty. */
  invalidCustom: boolean;
};

const PRESET_LABEL: Record<Exclude<ReportRangeKey, "custom">, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
};

function presetRange(
  key: Exclude<ReportRangeKey, "custom">,
): ResolvedReportRange {
  const todayStart = startOfTodayDhakaIso();
  const daysBack = key === "today" ? 0 : key === "7d" ? 6 : 29;

  return {
    key,
    label: PRESET_LABEL[key],
    fromIso: addDaysIso(todayStart, -daysBack),
    toIso: addDaysIso(todayStart, 1),
    fromDate: null,
    toDate: null,
    invalidCustom: false,
  };
}

/**
 * Resolve the report window from the page search params. Presets are anchored
 * to Dhaka midnight; custom dates are inclusive calendar days in Dhaka. An
 * invalid custom range falls back to the last 30 days.
 */
export function resolveReportRange(params: {
  range?: string;
  from?: string;
  to?: string;
}): ResolvedReportRange {
  if (params.range === "today") {
    return presetRange("today");
  }

  if (params.range === "7d") {
    return presetRange("7d");
  }

  if (params.range !== "custom") {
    return presetRange("30d");
  }

  const fromDate = params.from?.trim() ?? "";
  const toDate = params.to?.trim() ?? "";
  const fromIso = dhakaDateStartIso(fromDate);
  const toStartIso = dhakaDateStartIso(toDate);
  const toIso = toStartIso ? addDaysIso(toStartIso, 1) : null;

  if (!fromIso || !toIso || fromIso >= toIso) {
    return {
      ...presetRange("30d"),
      key: "custom",
      fromDate: fromDate || null,
      toDate: toDate || null,
      invalidCustom: true,
    };
  }

  return {
    key: "custom",
    label: `${fromDate} → ${toDate}`,
    fromIso,
    toIso,
    fromDate,
    toDate,
    invalidCustom: false,
  };
}
