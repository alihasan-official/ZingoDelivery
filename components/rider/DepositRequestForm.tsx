"use client";

import { useActionState } from "react";

import { requestCodDeposit } from "@/app/rider/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

export default function DepositRequestForm({
  pendingCash,
}: {
  pendingCash: number;
}) {
  const [state, formAction] = useActionState(requestCodDeposit, emptyFormState);

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <div>
        <label htmlFor="deposit-amount" className="label">
          Amount deposited (৳)
        </label>
        <input
          id="deposit-amount"
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          required
          max={pendingCash > 0 ? pendingCash : undefined}
          placeholder={pendingCash > 0 ? String(pendingCash) : "0"}
          className="field"
        />
        <p className="mt-1 text-[11px] text-subtle">
          Cash still with you: ৳{pendingCash.toLocaleString()}. Enter exactly
          what you handed to the admin team.
        </p>
      </div>

      <div>
        <label htmlFor="deposit-note" className="label">
          Note <span className="text-subtle">(optional)</span>
        </label>
        <input
          id="deposit-note"
          name="note"
          maxLength={300}
          placeholder="e.g. Deposited at origin counter"
          className="field"
        />
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <SubmitButton pendingLabel="Sending…" className="w-full sm:w-auto">
        Request verification
      </SubmitButton>
    </form>
  );
}
