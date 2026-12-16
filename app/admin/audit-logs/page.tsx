import {
  ChevronLeft,
  ChevronRight,
  Filter,
  ScrollText,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill, { type StatusTone } from "@/components/admin/StatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminButtonSecondary, adminCard, adminInput, adminLabel } from "@/lib/ui/admin";
import { formatDhakaDateTime, formatNumber } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Audit logs · Zingo Admin" };

const PAGE_SIZE = 25;

const ENTITY_OPTIONS = [
  "profiles",
  "products",
  "merchants",
  "orders",
  "promos",
  "promo_redemptions",
  "zones",
  "cod_ledger",
  "returns_refunds",
  "support_tickets",
  "support_messages",
  "store_credits",
  "merchant_settlements",
  "rider_issue_reports",
] as const;

const OPERATION_TONE: Record<string, StatusTone> = {
  insert: "emerald",
  update: "amber",
  delete: "red",
};

function operationOf(action: string): string {
  const parts = action.split(".");
  return parts[parts.length - 1] ?? action;
}

function entityTone(entity: string): StatusTone {
  if (entity === "orders" || entity === "merchant_settlements") return "brand";
  if (entity === "returns_refunds" || entity === "support_tickets") return "amber";
  if (entity === "profiles") return "blue";
  return "slate";
}

function formatMetadata(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return "[unserialisable metadata]";
    }
  }
  return String(value);
}

function compactMetadata(value: unknown): string {
  if (value === null || value === undefined) return "No fields recorded";
  if (typeof value !== "object") return String(value);
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return "No fields recorded";
  const parts = entries
    .filter(([key]) => key !== "operation")
    .slice(0, 6)
    .map(([key, item]) => {
      const text =
        typeof item === "string" || typeof item === "number" || typeof item === "boolean"
          ? String(item)
          : JSON.stringify(item);
      return `${key}: ${text.length > 48 ? `${text.slice(0, 45)}…` : text}`;
    });
  return parts.length > 0 ? parts.join(" · ") : "No fields recorded";
}

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function buildHref(filters: {
  entity: string;
  action: string;
  actor: string;
  page: number;
}): string {
  const params = new URLSearchParams();
  if (filters.entity) params.set("entity", filters.entity);
  if (filters.action) params.set("action", filters.action);
  if (filters.actor) params.set("actor", filters.actor);
  if (filters.page > 1) params.set("page", String(filters.page));
  const query = params.toString();
  return query ? `/admin/audit-logs?${query}` : "/admin/audit-logs";
}

export default async function AdminAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const entityRaw = firstParam(params.entity).trim();
  const entity = (ENTITY_OPTIONS as readonly string[]).includes(entityRaw)
    ? entityRaw
    : "";
  const action = firstParam(params.action).trim().slice(0, 80);
  const actor = firstParam(params.actor).trim();
  const pageRaw = Number.parseInt(firstParam(params.page), 10);
  const requestedPage = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const { supabase } = await requireAdmin();

  let query = supabase
    .from("audit_logs")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });

  if (entity) {
    query = query.eq("entity_type", entity);
  }
  if (action) {
    query = query.ilike("action", `%${action}%`);
  }
  if (actor) {
    query = query.eq("actor_role", actor);
  }

  const { data: logs, count, error } = await query.range(
    (requestedPage - 1) * PAGE_SIZE,
    requestedPage * PAGE_SIZE - 1,
  );

  const rows = logs ?? [];
  const total = count ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);

  const actorIds = [
    ...new Set(rows.map((log) => log.actor_id).filter((id): id is string => Boolean(id))),
  ];
  const { data: actors } =
    actorIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name, phone, role")
          .in("id", actorIds)
      : { data: [] };
  const actorById = new Map((actors ?? []).map((profile) => [profile.id, profile]));

  const filterState = { entity, action, actor };

  return (
    <div>
      <PageHeader
        eyebrow="Governance"
        title="Audit logs"
        description="Append-only record of privileged and operational changes across orders, catalog, staff, support, promos, COD and settlements. Read-only."
      />

      <form
        action="/admin/audit-logs"
        method="get"
        className={`${adminCard} p-4 sm:p-5`}
      >
        <div className="flex items-center gap-1.5 text-sm font-black text-content">
          <Filter size={15} aria-hidden="true" />
          Filter entries
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="audit-entity" className={adminLabel}>
              Entity
            </label>
            <select
              id="audit-entity"
              name="entity"
              defaultValue={entity}
              className={adminInput}
            >
              <option value="">All entities</option>
              {ENTITY_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="audit-action" className={adminLabel}>
              Action contains
            </label>
            <input
              id="audit-action"
              name="action"
              type="search"
              maxLength={80}
              defaultValue={action}
              placeholder="e.g. update or insert"
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="audit-actor" className={adminLabel}>
              Actor role
            </label>
            <select
              id="audit-actor"
              name="actor"
              defaultValue={actor}
              className={adminInput}
            >
              <option value="">Any actor</option>
              <option value="admin">Admin</option>
              <option value="support">Support</option>
              <option value="merchant">Merchant</option>
              <option value="rider">Rider</option>
              <option value="customer">Customer</option>
              <option value="system">System</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className={`${adminButtonSecondary} flex-1`}>
              Apply filters
            </button>
            <Link
              href="/admin/audit-logs"
              className={`${adminButtonSecondary} flex-1`}
            >
              Reset
            </Link>
          </div>
        </div>
      </form>

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          Audit logs could not be loaded. Refresh to retry.
        </p>
      ) : rows.length === 0 ? (
        <div className={`${adminCard} mt-4 p-8 text-center`}>
          <ScrollText size={28} className="mx-auto text-subtle" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-content">
            {entity || action || actor
              ? "No entries match these filters"
              : "No audit entries yet"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted">
            {entity || action || actor
              ? "Clear a filter or widen the search. Audit entries appear as soon as operational changes happen."
              : "Changes to orders, catalog, staff, support, promos, COD and settlements will be recorded here automatically."}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">
              Showing{" "}
              <strong className="text-content">
                {formatNumber((page - 1) * PAGE_SIZE + 1)}–
                {formatNumber((page - 1) * PAGE_SIZE + rows.length)}
              </strong>{" "}
              of <strong className="text-content">{formatNumber(total)}</strong>{" "}
              entries
            </p>
            <p className="text-[11px] text-subtle">Immutable · newest first</p>
          </div>

          <ul className="mt-3 space-y-2.5">
            {rows.map((log) => {
              const actorProfile = log.actor_id
                ? actorById.get(log.actor_id)
                : undefined;
              const actorLabel =
                actorProfile?.full_name?.trim() ||
                actorProfile?.phone?.trim() ||
                log.actor_role ||
                "System";
              const operation = operationOf(log.action);
              return (
                <li key={log.id} className={`${adminCard} p-4`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill tone={entityTone(log.entity_type)}>
                          {log.entity_type.replace(/_/g, " ")}
                        </StatusPill>
                        <StatusPill tone={OPERATION_TONE[operation] ?? "slate"}>
                          {operation}
                        </StatusPill>
                        <span className="font-mono text-xs font-semibold text-content">
                          {log.action}
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
                        <UserRound size={12} aria-hidden="true" />
                        {actorLabel}
                        {log.actor_role ? ` · ${log.actor_role}` : ""}
                        {log.entity_id ? ` · row ${log.entity_id}` : ""}
                      </p>
                      <p className="mt-0.5 text-[11px] text-subtle">
                        {formatDhakaDateTime(log.created_at)}
                      </p>
                    </div>
                  </div>
                  <details className="mt-2 rounded-lg border border-line bg-surface-2 px-2.5 py-2">
                    <summary className="cursor-pointer text-[11px] font-semibold text-muted">
                      {compactMetadata(log.metadata)}
                    </summary>
                    <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-muted">
                      {formatMetadata(log.metadata)}
                    </pre>
                  </details>
                </li>
              );
            })}
          </ul>

          {pageCount > 1 && (
            <nav
              aria-label="Audit log pages"
              className="mt-4 flex flex-wrap items-center justify-between gap-2"
            >
              {page > 1 ? (
                <Link
                  href={buildHref({ ...filterState, page: page - 1 })}
                  className={adminButtonSecondary}
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                  Newer
                </Link>
              ) : (
                <span className={`${adminButtonSecondary} pointer-events-none opacity-40`}>
                  <ChevronLeft size={15} aria-hidden="true" />
                  Newer
                </span>
              )}
              <span className="text-xs font-semibold text-muted">
                Page {formatNumber(page)} of {formatNumber(pageCount)}
              </span>
              {page < pageCount ? (
                <Link
                  href={buildHref({ ...filterState, page: page + 1 })}
                  className={adminButtonSecondary}
                >
                  Older
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
              ) : (
                <span className={`${adminButtonSecondary} pointer-events-none opacity-40`}>
                  Older
                  <ChevronRight size={15} aria-hidden="true" />
                </span>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
