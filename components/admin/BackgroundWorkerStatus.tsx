import { CheckCircle2, Clock3, RefreshCw } from "lucide-react";

import {
  backgroundWorkerHealth,
  type BackgroundWorkerStatus,
} from "@/lib/admin/backgroundStatus";

function relativeLabel(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs)) {
    return "just now";
  }
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) {
    return "less than a minute ago";
  }
  if (minutes === 1) {
    return "1 minute ago";
  }
  if (minutes < 60) {
    return `${minutes} minutes ago`;
  }
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
}

/**
 * Small status strip that answers "is anything happening while I am not
 * looking?" for both importers. Reads migration 047's
 * importer_background_status().
 */
export default function BackgroundWorkerStatusStrip({
  status,
}: {
  status: BackgroundWorkerStatus | null;
}) {
  const health = backgroundWorkerHealth(status);
  if (health === "unknown") {
    return null;
  }

  if (health === "healthy") {
    return (
      <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-100">
        <CheckCircle2 size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-bold">Background worker running.</span> Last
          pass {status?.lastCronAt ? relativeLabel(status.lastCronAt) : ""}
          {status?.lastCronOk === false && status.lastCronDetail
            ? ` — ${status.lastCronDetail}`
            : ""}
          . Scans, imports, ZIP batches and auto-sync continue after you close
          this tab.
        </p>
      </div>
    );
  }

  return (
    <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
      <Clock3 size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <p>
          <span className="font-bold">
            Background worker {health === "never" ? "has not reported yet" : "looks idle"}.
          </span>{" "}
          {status?.lastCronAt
            ? `Last pass ${relativeLabel(status.lastCronAt)}.`
            : "No scheduled pass has reached this app."}{" "}
          Until it runs, jobs only advance while an importer page is open. The
          GitHub fallback tries every 5 minutes.
          {status && !status.cronJobActive
            ? " The in-database scheduler is not active."
            : ""}
        </p>
        {status?.lastCronOk === false && status.lastCronDetail && (
          <p className="mt-1 font-semibold">Last error: {status.lastCronDetail}</p>
        )}
        <p className="mt-1 flex items-center gap-1 opacity-80">
          <RefreshCw size={11} aria-hidden="true" />
          Reload this page to check again.
        </p>
      </div>
    </div>
  );
}
