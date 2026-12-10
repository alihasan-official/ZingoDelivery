const BDT_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const NUMBER_FORMATTER = new Intl.NumberFormat("en-US");

const DHAKA_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

const DHAKA_DATE = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "Asia/Dhaka",
});

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function formatBdt(value: number): string {
  const amount = Number.isFinite(value) ? value : 0;
  return `৳${BDT_FORMATTER.format(amount)}`;
}

export function formatNumber(value: number): string {
  return NUMBER_FORMATTER.format(Number.isFinite(value) ? value : 0);
}

export function formatDhakaDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return "—";
  }

  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : DHAKA_DATE_TIME.format(date);
}

export function formatDhakaDate(iso: string | null | undefined): string {
  if (!iso) {
    return "—";
  }

  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : DHAKA_DATE.format(date);
}

/** ISO timestamp for midnight today in Bangladesh (UTC+6, no DST). */
export function startOfTodayDhakaIso(): string {
  const shifted = new Date(Date.now() + DHAKA_OFFSET_MS);
  const midnightUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );

  return new Date(midnightUtc - DHAKA_OFFSET_MS).toISOString();
}

/** Add whole days to an ISO timestamp. Safe here because Dhaka has no DST. */
export function addDaysIso(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();
}

/**
 * Convert a `YYYY-MM-DD` calendar date into the ISO timestamp for midnight in
 * Dhaka. Returns null for malformed or impossible dates such as 2026-02-31.
 */
export function dhakaDateStartIso(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMidnight = Date.UTC(year, month - 1, day);
  const parsed = new Date(utcMidnight);

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return new Date(utcMidnight - DHAKA_OFFSET_MS).toISOString();
}
