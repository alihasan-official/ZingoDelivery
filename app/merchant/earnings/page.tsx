import { Banknote, ReceiptText, Wallet } from "lucide-react";
import type { Metadata } from "next";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import { requireMerchant } from "@/lib/auth/require-merchant";
import { adminCard } from "@/lib/ui/admin";
import {
  formatBdt,
  formatDhakaDate,
  formatDhakaDateTime,
  formatNumber,
} from "@/lib/utils/format";

export const metadata: Metadata = { title: "Merchant earnings · ZingoDelivery" };

function settlementTone(status: string): "amber" | "brand" | "emerald" {
  if (status === "paid") return "emerald";
  if (status === "approved") return "brand";
  return "amber";
}

export default async function MerchantEarningsPage() {
  const { supabase, user } = await requireMerchant();
  const { data: store } = await supabase
    .from("merchants")
    .select("id, commission_rate, is_active, is_suspended")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!store) {
    return (
      <div>
        <PageHeader eyebrow="Store operations" title="Earnings & payouts" />
        <div className={`${adminCard} p-6 text-sm text-muted`}>
          Set up your store profile to see earnings.
        </div>
      </div>
    );
  }

  const [ordersResult, settlementsResult] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_number, subtotal, discount_amount, status, delivered_at, created_at")
      .eq("merchant_id", store.id)
      .eq("status", "delivered")
      .order("delivered_at", { ascending: false })
      .limit(200),
    supabase
      .from("merchant_settlements")
      .select("*")
      .eq("merchant_id", store.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const deliveredOrders = ordersResult.data ?? [];
  const settlements = settlementsResult.data ?? [];
  const commissionRate = Number(store.commission_rate);
  const grossTotal = deliveredOrders.reduce(
    (sum, order) => sum + Number(order.subtotal) - Number(order.discount_amount),
    0,
  );
  const totalCommission = (grossTotal * commissionRate) / 100;
  const netTotal = Math.max(0, grossTotal - totalCommission);
  const paidOut = settlements
    .filter((settlement) => settlement.status === "paid")
    .reduce((sum, settlement) => sum + Number(settlement.net_amount), 0);
  const pendingPayout = Math.max(0, netTotal - paidOut);
  const loadError = ordersResult.error ?? settlementsResult.error;

  return (
    <div>
      <PageHeader
        eyebrow="Store operations"
        title="Earnings & payouts"
        description="Delivered order totals, platform commission and settlement batches recorded by Zingo admin."
      />

      {store.is_suspended && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Your store is suspended. Existing earnings and settlement history remain visible, but new payouts may be held for review.
        </p>
      )}

      {loadError && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Some earnings data could not be loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Delivered sales</p>
          <p className="mt-1 text-xl font-black text-content">{formatBdt(grossTotal)}</p>
          <p className="mt-0.5 text-[11px] text-muted">{formatNumber(deliveredOrders.length)} delivered orders</p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Platform commission</p>
          <p className="mt-1 text-xl font-black text-content">{formatBdt(totalCommission)}</p>
          <p className="mt-0.5 text-[11px] text-muted">{formatNumber(commissionRate)}% rate</p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Net earnings</p>
          <p className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300">{formatBdt(netTotal)}</p>
          <p className="mt-0.5 text-[11px] text-muted">After commission</p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Not yet marked paid</p>
          <p className="mt-1 text-xl font-black text-amber-700 dark:text-amber-300">{formatBdt(pendingPayout)}</p>
          <p className="mt-0.5 text-[11px] text-muted">{formatBdt(paidOut)} paid out</p>
        </div>
      </div>

      <section className={`${adminCard} mt-5 p-4 sm:p-5`}>
        <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
          <Wallet size={15} aria-hidden="true" />
          Settlement batches
        </h2>
        {settlements.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line bg-surface-2 p-4 text-center text-xs text-muted">
            No settlement batches have been created yet. Zingo admin reconciles COD and records payouts here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {settlements.map((settlement) => (
              <li key={settlement.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-content">
                    {formatDhakaDate(settlement.period_start)} – {formatDhakaDate(settlement.period_end)}
                  </span>
                  <span className="block text-[11px] text-muted">
                    Gross {formatBdt(Number(settlement.gross_amount))} · Commission {formatBdt(Number(settlement.commission_amount))}
                    {settlement.note ? ` · ${settlement.note}` : ""}
                  </span>
                </span>
                <span className="font-black tabular-nums text-content">{formatBdt(Number(settlement.net_amount))}</span>
                <StatusPill tone={settlementTone(settlement.status)}>{settlement.status}</StatusPill>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${adminCard} mt-5 p-4 sm:p-5`}>
        <h2 className="flex items-center gap-1.5 text-sm font-black uppercase tracking-wide text-muted">
          <ReceiptText size={15} aria-hidden="true" />
          Delivered orders
        </h2>
        {deliveredOrders.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line bg-surface-2 p-4 text-center text-xs text-muted">
            No delivered orders yet. Completed deliveries will appear here with their payout share.
          </p>
        ) : (
          <>
            <ul className="mt-3 divide-y divide-line">
              {deliveredOrders.map((order) => {
                const gross = Number(order.subtotal) - Number(order.discount_amount);
                const net = Math.max(0, gross - (gross * commissionRate) / 100);
                return (
                  <li key={order.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-content">{order.order_number}</span>
                      <span className="block text-[11px] text-muted">
                        Delivered {order.delivered_at ? formatDhakaDateTime(order.delivered_at) : formatDhakaDateTime(order.created_at)}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block text-xs text-muted">Sale {formatBdt(gross)}</span>
                      <span className="block font-bold tabular-nums text-content">{formatBdt(net)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 flex items-center gap-1.5 border-t border-line pt-3 text-[11px] text-muted">
              <Banknote size={13} aria-hidden="true" />
              Showing the latest {formatNumber(deliveredOrders.length)} delivered orders. Final payout values come from admin settlement batches.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
