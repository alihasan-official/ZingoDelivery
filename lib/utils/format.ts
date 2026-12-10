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

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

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
