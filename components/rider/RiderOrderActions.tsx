"use client";

import { CheckCircle2, Truck, Wallet } from "lucide-react";
import { useActionState } from "react";

import { confirmDelivery, markPickedUp } from "@/app/rider/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { formatBdt } from "@/lib/utils/format";

export function PickupForm({ orderId }: { orderId: string }) {
  const [state, formAction] = useActionState(markPickedUp, emptyFormState);

  return (
    <form action={formAction}>
      <input type="hidden" name="order_id" value={orderId} />

      <SubmitButton pendingLabel="Confirming pickup…" className="w-full">
        <Truck size={16} aria-hidden="true" />
        Picked up — start delivery
      </SubmitButton>

      <FormFeedback error={state.error} success={state.success} />
    </form>
  );
}

export function DeliveryForm({
  orderId,
  total,
}: {
  orderId: string;
  total: number;
}) {
  const [state, formAction] = useActionState(confirmDelivery, emptyFormState);

  return (
    <form action={formAction}>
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
          The amount must match the order total exactly. The COD ledger is
          created when you confirm.
        </p>
      </div>

      <label className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700">
        <input
          type="checkbox"
          required
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
        />
        <span>
          I collected <strong>{formatBdt(total)}</strong> from the customer.
        </span>
      </label>

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-3">
        <SubmitButton pendingLabel="Confirming delivery…" className="w-full">
          <CheckCircle2 size={16} aria-hidden="true" />
          Confirm delivered
        </SubmitButton>
      </div>
    </form>
  );
}
