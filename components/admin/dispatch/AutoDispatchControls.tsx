"use client";

import { Bot, Play, Power, Timer } from "lucide-react";
import { useActionState } from "react";

import {
  runAutoDispatchNow,
  setAutomationEnabled,
  updateAutomationSettings,
} from "@/app/admin/dispatch/actions";
import { emptyFormState } from "@/lib/forms/types";
import {
  adminButton,
  adminButtonSecondary,
  adminInput,
  adminLabel,
} from "@/lib/ui/admin";
import { formatNumber } from "@/lib/utils/format";
import type {
  AutomationRunRow,
  AutomationSettingsRow,
} from "@/types/database";

function formatRunTime(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

export default function AutoDispatchControls({
  settings,
  runs,
  serviceConfigured,
  waitingSingles,
}: {
  settings: AutomationSettingsRow | null;
  runs: AutomationRunRow[];
  serviceConfigured: boolean;
  waitingSingles: number;
}) {
  const [runState, runAction, runPending] = useActionState(
    runAutoDispatchNow,
    emptyFormState,
  );

  if (!settings) {
    return (
      <p className="text-sm text-muted">
        Automation settings are not available yet. Apply migration{" "}
        <strong>019</strong> (and <strong>021</strong>), then refresh.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-black text-content">
            <Bot size={17} aria-hidden="true" />
            Auto-dispatch
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                settings.enabled
                  ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900"
                  : "bg-surface-2 text-muted ring-line"
              }`}
            >
              {settings.enabled ? "On" : "Off"}
            </span>
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Ready orders wait {formatNumber(settings.wait_minutes)} min, then
            group into trips of up to {formatNumber(settings.max_orders)} with
            pins within {formatNumber(settings.max_pin_km)} km — unless the
            zone is quiet, when a lone order goes to the pool immediately.
            Unclaimed trips split into single orders after{" "}
            {formatNumber(settings.unclaimed_expiry_minutes)} min.{" "}
            {formatNumber(waitingSingles)} lone order(s) currently waiting for
            a batch or the legacy pool.
          </p>
        </div>
        <form action={setAutomationEnabled}>
          <input
            type="hidden"
            name="enabled"
            value={settings.enabled ? "false" : "true"}
          />
          <button type="submit" className={adminButtonSecondary}>
            <Power size={15} aria-hidden="true" />
            {settings.enabled ? "Turn off" : "Turn on"}
          </button>
        </form>
      </div>

      {!serviceConfigured && (
        <p
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          role="alert"
        >
          <code>SUPABASE_SERVICE_ROLE_KEY</code> is not set on the server. The
          database scheduler (migration 023) still runs every minute and
          Run now below pushes rider alerts with your admin session — the
          key is only needed later for OSRM route optimization.
        </p>
      )}

      <form
        action={updateAutomationSettings}
        className="grid gap-3 sm:grid-cols-4"
      >
        <div>
          <label htmlFor="wait_minutes" className={adminLabel}>
            Batch window (min)
          </label>
          <input
            id="wait_minutes"
            name="wait_minutes"
            type="number"
            min={0}
            max={120}
            defaultValue={settings.wait_minutes}
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="unclaimed_expiry_minutes" className={adminLabel}>
            Unclaimed expiry (min)
          </label>
          <input
            id="unclaimed_expiry_minutes"
            name="unclaimed_expiry_minutes"
            type="number"
            min={1}
            max={1440}
            defaultValue={settings.unclaimed_expiry_minutes}
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="max_pin_km" className={adminLabel}>
            Max pin spread (km)
          </label>
          <input
            id="max_pin_km"
            name="max_pin_km"
            type="number"
            min={1}
            max={6}
            step={0.5}
            defaultValue={settings.max_pin_km}
            className={adminInput}
          />
        </div>
        <div className="flex items-end">
          <button type="submit" className={`${adminButtonSecondary} w-full`}>
            <Timer size={15} aria-hidden="true" />
            Save settings
          </button>
        </div>
      </form>

      <form action={runAction} className="space-y-2">
        {runState.error && (
          <p
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200"
            role="alert"
          >
            {runState.error}
          </p>
        )}
        {runState.success && (
          <p
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
            role="status"
          >
            {runState.success}
          </p>
        )}
        <button
          type="submit"
          disabled={runPending || !serviceConfigured}
          className={`${adminButton} w-full sm:w-auto`}
        >
          <Play size={16} aria-hidden="true" />
          {runPending ? "Running…" : "Run auto-dispatch now"}
        </button>
      </form>

      {runs.length > 0 && (
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Recent runs
          </h3>
          <ul className="mt-2 space-y-1.5 text-xs text-muted">
            {runs.map((run) => (
              <li
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-2/70 px-3 py-2 ring-1 ring-inset ring-line"
              >
                <span>
                  <span className="font-bold capitalize text-content">
                    {run.source}
                  </span>{" "}
                  · {formatRunTime(run.started_at)} · {run.status}
                </span>
                <span>
                  {formatNumber(run.trips_created)} trip(s) ·{" "}
                  {formatNumber(run.expired_count)} expired ·{" "}
                  {formatNumber(run.held_count)} held ·{" "}
                  {formatNumber(run.singles_notified)} alert(s)
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
