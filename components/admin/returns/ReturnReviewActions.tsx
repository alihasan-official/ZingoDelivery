"use client";

import { Banknote, Check, X } from "lucide-react";
import { useActionState, useState } from "react";

import {
  decideReturn,
  markReturnRefunded,
} from "@/app/admin/returns/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminLabel, adminTextarea } from "@/lib/ui/admin";
import { formatBdt } from "@/lib/utils/format";

export function ApproveReturnForm({
  returnId,
  orderId,
  maxAmount,
}: {
  returnId: string;
  orderId: string;
  maxAmount: number;
}) {
  const [state, formAction] = useActionState(decideReturn, emptyFormState);
  const [amount, setAmount] = useState(
    maxAmount > 0 ? maxAmount.toFixed(2) : "0",
  );

  const numeric = Number(amount);
  const invalid = !Number.isFinite(numeric) || numeric < 0 || numeric > maxAmount;

  return (
    <form action={formAction}>
      <input type="hidden" name="return_id" value={returnId} />
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="decision" value="approve" />

      <label htmlFor={`refund-${returnId}`} className={adminLabel}>
        Refund amount
      </label>
      <div className="flex items-center gap-2">
        <input
          id={`refund-${returnId}`}
          name="refund_amount"
          type="number"
          required
          min={0}
          max={maxAmount}
          step="0.01"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
        />
        <button
          type="button"
          onClick={() => setAmount(maxAmount.toFixed(2))}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Full {formatBdt(maxAmount)}
        </button>
      </div>

      <div className="mt-2">
        <label htmlFor={`approve-note-${returnId}`} className={adminLabel}>
          Decision note (optional)
        </label>
        <textarea
          id={`approve-note-${returnId}`}
          name="note"
          rows={2}
          maxLength={500}
          placeholder="Inspection result or refund reason"
          className={adminTextarea}
        />
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-2 flex justify-end">
        <SubmitButton pendingLabel="Approving…" disabled={invalid}>
          <Check size={14} aria-hidden="true" />
          Approve
        </SubmitButton>
      </div>
    </form>
  );
}

export function RejectReturnForm({
  returnId,
  orderId,
}: {
  returnId: string;
  orderId: string;
}) {
  const [state, formAction] = useActionState(decideReturn, emptyFormState);

  return (
    <form action={formAction}>
      <input type="hidden" name="return_id" value={returnId} />
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="decision" value="reject" />

      <label htmlFor={`reject-note-${returnId}`} className={adminLabel}>
        Rejection note (optional)
      </label>
      <textarea
        id={`reject-note-${returnId}`}
        name="note"
        rows={2}
        maxLength={500}
        placeholder="Why is this request being rejected?"
        className={adminTextarea}
      />

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-2 flex justify-end">
        <SubmitButton pendingLabel="Rejecting…" variant="danger">
          <X size={14} aria-hidden="true" />
          Reject request
        </SubmitButton>
      </div>
    </form>
  );
}

export function MarkRefundedForm({
  returnId,
  orderId,
}: {
  returnId: string;
  orderId: string;
}) {
  const [state, formAction] = useActionState(
    markReturnRefunded,
    emptyFormState,
  );

  return (
    <form action={formAction}>
      <input type="hidden" name="return_id" value={returnId} />
      <input type="hidden" name="order_id" value={orderId} />

      <label htmlFor={`handover-note-${returnId}`} className={adminLabel}>
        Handover note (optional)
      </label>
      <textarea
        id={`handover-note-${returnId}`}
        name="note"
        rows={2}
        maxLength={500}
        placeholder="Cash handed back, bKash reference, or witness name"
        className={adminTextarea}
      />

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-2 flex justify-end">
        <SubmitButton pendingLabel="Marking refunded…">
          <Banknote size={14} aria-hidden="true" />
          Mark COD refunded
        </SubmitButton>
      </div>
    </form>
  );
}
