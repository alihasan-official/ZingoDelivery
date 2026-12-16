import { Banknote, Store, Wallet } from "lucide-react";
import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import SettlementActions from "@/components/admin/settlements/SettlementActions";
import SettlementForm from "@/components/admin/settlements/SettlementForm";
import { requireAdmin } from "@/lib/auth/require-admin";
import { adminCard } from "@/lib/ui/admin";
import {
  formatBdt,
  formatDhakaDate,
  formatDhakaDateTime,
  formatNumber,
} from "@/lib/utils/format";

export const metadata: Metadata = { title: "Merchant settlements · Zingo Admin" };

function dhakaDateInput(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function settlementTone(status: string): "amber" | "brand" | "emerald" {
  if (status === "paid") return "emerald";
  if (status === "approved") return "brand";
  return "amber";
}

export default async function AdminSettlementsPage() {
  const { supabase } = await requireAdmin();

  const [merchantsResult, settlementsResult] = await Promise.all([
    supabase
      .from("merchants")
      .select("id, store_name, commission_rate, is_active, is_suspended")
      .order("store_name", { ascending: true }),
    supabase
      .from("merchant_settlements")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const merchants = merchantsResult.data ?? [];
  const settlements = settlementsResult.data ?? [];
  const loadError = merchantsResult.error ?? settlementsResult.error;

  const merchantNameById = new Map(
    merchants.map((merchant) => [merchant.id, merchant.store_name]),
  );
  const merchantOptions = merchants
    .filter((merchant) => !merchant.is_suspended)
    .map((merchant) => ({
      id: merchant.id,
      label: `${merchant.store_name} · ${Number(merchant.commission_rate)}% commission${merchant.is_active ? "" : " · awaiting approval"}`,
    }));

  const pendingTotal = settlements
    .filter((row) => row.status !== "paid")
    .reduce((sum, row) => sum + Math.round(Number(row.net_amount) * 100), 0);
  const paidTotal = settlements
    .filter((row) => row.status === "paid")
    .reduce((sum, row) => sum + Math.round(Number(row.net_amount) * 100), 0);

  const today = dhakaDateInput(new Date());
  const monthStart = `${today.slice(0, 8)}01`;

  return (
    <div>
      <PageHeader
        eyebrow="Operations & finance"
        title="Merchant settlements"
        description="Create payout batches from delivered merchant orders, approve them, then record payout completion. Every change is audited."
      />

      {loadError && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Some settlement data could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Open batches
          </p>
          <p className="mt-1 text-xl font-black text-content">
            {formatNumber(settlements.filter((row) => row.status !== "paid").length)}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {formatBdt(pendingTotal / 100)} awaiting payout
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Paid out
          </p>
          <p className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300">
            {formatBdt(paidTotal / 100)}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {formatNumber(settlements.filter((row) => row.status === "paid").length)} completed batches
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Merchant stores
          </p>
          <p className="mt-1 text-xl font-black text-content">
            {formatNumber(merchants.length)}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {formatNumber(merchants.filter((m) => m.is_active && !m.is_suspended).length)} live
          </p>
        </div>
      </div>

      <div className="mt-5">
        <SettlementForm
          merchants={merchantOptions}
          defaultStart={monthStart}
          defaultEnd={today}
        />
      </div>

      <section className={`${adminCard} mt-5 p-4 sm:p-5`}>
        <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
          <Wallet size={15} aria-hidden="true" />
          Settlement batches
        </h2>
        {settlements.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-line bg-surface-2 p-8 text-center">
            <Banknote size={26} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-content">No batches yet</p>
            <p className="mt-1 text-xs text-muted">
              Choose a store and delivered date range above to create the first payout batch.
            </p>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {settlements.map((settlement) => (
              <li key={settlement.id} className="flex flex-wrap items-start gap-3 py-4">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300">
                  <Store size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-black text-content">
                      {merchantNameById.get(settlement.merchant_id) ?? "Deleted store"}
                    </p>
                    <StatusPill tone={settlementTone(settlement.status)}>
                      {settlement.status}
                    </StatusPill>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    {formatDhakaDate(settlement.period_start)} – {formatDhakaDate(settlement.period_end)}
                    {" · "}Created {formatDhakaDateTime(settlement.created_at)}
                  </p>
                  {settlement.note && (
                    <p className="mt-0.5 text-[11px] text-muted">{settlement.note}</p>
                  )}
                  <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <div>
                      <dt className="inline text-muted">Gross </dt>
                      <dd className="inline font-bold tabular-nums text-content">
                        {formatBdt(Number(settlement.gross_amount))}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline text-muted">Commission </dt>
                      <dd className="inline font-bold tabular-nums text-content">
                        {formatBdt(Number(settlement.commission_amount))}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline text-muted">Net payout </dt>
                      <dd className="inline font-black tabular-nums text-emerald-700 dark:text-emerald-300">
                        {formatBdt(Number(settlement.net_amount))}
                      </dd>
                    </div>
                  </dl>
                  {(settlement.approved_at || settlement.paid_at) && (
                    <p className="mt-1 text-[11px] text-muted">
                      {settlement.approved_at ? `Approved ${formatDhakaDateTime(settlement.approved_at)}` : ""}
                      {settlement.paid_at ? ` · Paid ${formatDhakaDateTime(settlement.paid_at)}` : ""}
                    </p>
                  )}
                </div>
                <SettlementActions settlementId={settlement.id} status={settlement.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
