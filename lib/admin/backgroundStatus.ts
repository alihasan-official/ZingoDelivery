import type { Json } from "@/types/database";

export type BackgroundWorkerStatus = {
  cronJobActive: boolean;
  lastCronAt: string | null;
  lastCronOk: boolean | null;
  lastCronDetail: string | null;
};

function asRecord(value: Json | null | undefined): Record<string, Json> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, Json>;
}

/** Parse public.importer_background_status() (migration 047). */
export function parseBackgroundWorkerStatus(
  value: Json | null | undefined,
): BackgroundWorkerStatus | null {
  const row = asRecord(value);
  if (!row) {
    return null;
  }
  const lastCronAt =
    typeof row["last_cron_at"] === "string" ? row["last_cron_at"] : null;
  const lastCronOk =
    row["last_cron_ok"] === true
      ? true
      : row["last_cron_ok"] === false
        ? false
        : null;
  return {
    cronJobActive: row["cron_job_active"] === true,
    lastCronAt,
    lastCronOk,
    lastCronDetail:
      typeof row["last_cron_detail"] === "string"
        ? row["last_cron_detail"]
        : null,
  };
}

export type BackgroundWorkerHealth = "healthy" | "stale" | "never" | "unknown";

/** Classify a status for display. A healthy worker ran in the last 5 minutes. */
export function backgroundWorkerHealth(
  status: BackgroundWorkerStatus | null,
): BackgroundWorkerHealth {
  if (!status) {
    return "unknown";
  }
  if (!status.lastCronAt) {
    return "never";
  }
  const ranAt = Date.parse(status.lastCronAt);
  if (!Number.isFinite(ranAt)) {
    return "unknown";
  }
  return Date.now() - ranAt <= 5 * 60 * 1000 ? "healthy" : "stale";
}
