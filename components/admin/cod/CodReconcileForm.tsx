"use client";

import { Banknote } from "lucide-react";
import { useActionState, useState } from "react";

import { reconcileCod } from "@/app/admin/cod/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminInput, adminLabel } from "@/lib/ui/admin";
import { formatBdt } from "@/lib/utils/format";

export default function CodReconcileForm({
  ledgerId,
  outstanding,
}: {
  ledgerId: string;
  outstanding: number;
}) {
  const [state, formAction] = useActionState(reconcileCod, emptyFormState);
  const [amount, setAmount] = useState(outstanding.toFixed(2));

  const numeric = Number(amount);
  const invalid =
    !Number.isFinite(numeric) || numeric <= 0 || numeric > outstanding;

  return (
    <form action={formAction}>
      <input type="hidden" name="ledger_id" value={ledgerId} />

      <label htmlFor={`deposit-${ledgerId}`} className={adminLabel}>
        Deposit received
      </label>
      <div className="flex items-center gap-2">
        <input
          id={`deposit-${ledgerId}`}
          name="deposited_amount"
          type="number"
          required
          min={0.01}
          max={outstanding}
          step="0.01"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          className={adminInput}
        />
        <button
          type="button"
          onClick={() => setAmount(outstanding.toFixed(2))}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Full {formatBdt(outstanding)}
        </button>
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-2 flex justify-end">
        <SubmitButton pendingLabel="Recording…" disabled={invalid}>
          <Banknote size={14} aria-hidden="true" />
          Record deposit
        </SubmitButton>
      </div>
    </form>
  );
}
