"use client";

import { Bike } from "lucide-react";
import { useActionState } from "react";

import { createTrip } from "@/app/admin/dispatch/actions";
import { emptyFormState } from "@/lib/forms/types";
import { formatBdt, formatNumber } from "@/lib/utils/format";
import type { AdminReadyOrder } from "@/types/database";

export default function CreateTripForm({ orders }: { orders: AdminReadyOrder[] }) {
  const [state, formAction, pending] = useActionState(createTrip, emptyFormState);

  return (
    <form action={formAction} className="space-y-2">
      {orders.map((order) => (
        <label
          key={order.id}
          className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface-2/60 px-3.5 py-3 transition hover:border-brand-300"
        >
          <input
            type="checkbox"
            name="order_ids"
            value={order.id}
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-line text-brand-600 focus:ring-brand-500"
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-black text-content">
                {order.order_number}
              </span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-muted ring-1 ring-inset ring-line">
                {order.zone_name}
              </span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold text-muted ring-1 ring-inset ring-line">
                {formatNumber(order.pickup_stop_count)} pickup stop
                {order.pickup_stop_count === 1 ? "" : "s"} ·{" "}
                {formatNumber(order.item_count)} item(s)
              </span>
            </span>
            <span className="mt-1 block truncate text-xs text-muted">
              {order.customer_name} — {order.delivery_address}
            </span>
            <span className="mt-0.5 block text-[11px] text-muted">
              {formatNumber(order.distance_km)} km · COD{" "}
              <span className="font-bold text-content">
                {formatBdt(order.total_payable)}
              </span>
            </span>
          </span>
        </label>
      ))}

      {state.error && (
        <p
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200"
          role="alert"
        >
          {state.error}
        </p>
      )}
      {state.success && (
        <p
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          role="status"
        >
          {state.success}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || orders.length === 0}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Bike size={17} aria-hidden="true" />
        {pending ? "Creating trip…" : "Create trip in rider pool"}
      </button>
      <p className="text-[11px] leading-relaxed text-muted">
        Tick 1–3 orders from the same zone whose delivery pins are close
        together. Shared hub/supplier pickups become one stop covering every
        order in the trip.
      </p>
    </form>
  );
}
