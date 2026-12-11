"use client";

import { CheckCircle2, Truck, Wallet, X } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";

import { confirmDelivery, markPickedUp } from "@/app/rider/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { formatBdt } from "@/lib/utils/format";

export function PickupForm({
  orderId,
  onSuccess,
}: {
  orderId: string;
  onSuccess?: () => void;
}) {
  const [state, formAction] = useActionState(markPickedUp, emptyFormState);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (state.success && handled.current !== state.success) {
      handled.current = state.success;
      onSuccess?.();
    }
  }, [state.success, onSuccess]);

  return (
    <form action={formAction}>
      <input type="hidden" name="order_id" value={orderId} />

      <SubmitButton
        pendingLabel="Starting delivery…"
        className="min-h-[52px] w-full !rounded-2xl bg-brand-600 px-4 text-sm !font-black hover:bg-brand-700"
      >
        <Truck size={18} aria-hidden="true" />
        Confirm Pickup &amp; Start Delivery (On the Way)
      </SubmitButton>

      <FormFeedback error={state.error} success={state.success} />
    </form>
  );
}

export function DeliveryForm({
  orderId,
  total,
  onSuccess,
}: {
  orderId: string;
  total: number;
  onSuccess?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(confirmDelivery, emptyFormState);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (state.success && handled.current !== state.success) {
      handled.current = state.success;
      setOpen(false);
      onSuccess?.();
    }
  }, [state.success, onSuccess]);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]"
      >
        <CheckCircle2 size={18} aria-hidden="true" />
        Complete Delivery &amp; Collect
        <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-bold">
          {formatBdt(total)}
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delivery"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-black tracking-tight text-slate-900">
                  Confirm delivery
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  Only confirm after the customer has the parcel.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form action={formAction} className="mt-4">
              <input type="hidden" name="order_id" value={orderId} />
              <input
                type="hidden"
                name="collected_amount"
                value={total.toFixed(2)}
              />

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3">
                <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                  <Wallet size={16} aria-hidden="true" />
                  Collect {formatBdt(total)} in cash
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Amount must match the order total exactly. This creates your
                  COD ledger entry.
                </p>
              </div>

              <label className="mt-3 flex min-h-11 items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  required
                  className="mt-0.5 h-5 w-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>
                  I collected <strong>{formatBdt(total)}</strong> cash from the
                  customer.
                </span>
              </label>

              <FormFeedback error={state.error} success={state.success} />

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <SubmitButton
                  pendingLabel="Confirming…"
                  className="min-h-11 flex-1"
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Confirm delivery
                </SubmitButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
