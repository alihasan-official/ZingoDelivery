"use client";

import {
  Ban,
  Bike,
  Gift,
  RotateCcw,
  Send,
} from "lucide-react";
import { useActionState } from "react";

import {
  supportCancelOrder,
  supportGrantCredit,
  supportReassignOrder,
  supportResolveReturn,
} from "@/app/support-desk/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import {
  adminCard,
  adminInput,
  adminLabel,
} from "@/lib/ui/admin";

function ReassignForm({
  orderId,
  currentRiderId,
  riders,
}: {
  orderId: string;
  currentRiderId: string | null;
  riders: Array<{ id: string; label: string }>;
}) {
  const [state, action] = useActionState(supportReassignOrder, emptyFormState);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="order_id" value={orderId} />
      <label htmlFor="support-rider" className={adminLabel}>
        Assign rider
      </label>
      <select
        id="support-rider"
        name="rider_id"
        defaultValue={currentRiderId ?? ""}
        className={adminInput}
      >
        <option value="">Unassigned (dispatch pool)</option>
        {riders.map((rider) => (
          <option key={rider.id} value={rider.id}>
            {rider.label}
          </option>
        ))}
      </select>
      <FormFeedback error={state.error} success={state.success} />
      <SubmitButton variant="secondary" pendingLabel="Reassigning…">
        <Bike size={15} aria-hidden="true" />
        Update rider
      </SubmitButton>
    </form>
  );
}

function CancelForm({ orderId }: { orderId: string }) {
  const [state, action] = useActionState(supportCancelOrder, emptyFormState);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="order_id" value={orderId} />
      <label htmlFor="support-cancel-reason" className={adminLabel}>
        Cancellation reason
      </label>
      <textarea
        id="support-cancel-reason"
        name="reason"
        required
        minLength={3}
        maxLength={300}
        rows={2}
        placeholder="e.g. Customer requested cancellation after calling support"
        className={adminInput}
      />
      <FormFeedback error={state.error} success={state.success} />
      <SubmitButton
        variant="danger"
        pendingLabel="Cancelling…"
        confirmMessage="Cancel this order and release reserved stock? This cannot be undone."
      >
        <Ban size={15} aria-hidden="true" />
        Cancel order
      </SubmitButton>
    </form>
  );
}

function ReturnDecisionForm({
  returnId,
  orderId,
  status,
  refundAmount,
}: {
  returnId: string;
  orderId: string;
  status: string;
  refundAmount: number;
}) {
  const [state, action] = useActionState(supportResolveReturn, emptyFormState);
  return (
    <form action={action} className="space-y-2 rounded-xl border border-line bg-surface-2 p-3">
      <input type="hidden" name="return_id" value={returnId} />
      <input type="hidden" name="order_id" value={orderId} />
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor={`support-return-decision-${returnId}`} className={adminLabel}>
            Decision
          </label>
          <select
            id={`support-return-decision-${returnId}`}
            name="decision"
            defaultValue={status === "approved" ? "refund" : "approve"}
            className={adminInput}
          >
            <option value="approve">Approve refund queue</option>
            <option value="reject">Reject request</option>
            <option value="refund">Mark refund handed back</option>
          </select>
        </div>
        <div>
          <label htmlFor={`support-return-amount-${returnId}`} className={adminLabel}>
            Refund amount (৳)
          </label>
          <input
            id={`support-return-amount-${returnId}`}
            name="refund_amount"
            type="number"
            min={0}
            step="0.01"
            defaultValue={refundAmount > 0 ? refundAmount : ""}
            className={adminInput}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`support-return-note-${returnId}`} className={adminLabel}>
          Decision note
        </label>
        <input
          id={`support-return-note-${returnId}`}
          name="note"
          required
          minLength={3}
          maxLength={500}
          placeholder="Reason for this decision"
          className={adminInput}
        />
      </div>
      <FormFeedback error={state.error} success={state.success} />
      <SubmitButton
        variant="secondary"
        pendingLabel="Saving decision…"
        confirmMessage="Record this return decision? Refund finalisation affects COD reconciliation."
      >
        <RotateCcw size={15} aria-hidden="true" />
        Save return decision
      </SubmitButton>
    </form>
  );
}

function GrantCreditForm({
  customerId,
  orderId,
}: {
  customerId: string;
  orderId: string;
}) {
  const [state, action] = useActionState(supportGrantCredit, emptyFormState);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="customer_id" value={customerId} />
      <input type="hidden" name="order_id" value={orderId} />
      <div>
        <label htmlFor="support-credit-amount" className={adminLabel}>
          Credit amount (৳, max 2,000)
        </label>
        <input
          id="support-credit-amount"
          name="amount"
          type="number"
          required
          min={0.01}
          max={2000}
          step="0.01"
          placeholder="e.g. 100"
          className={adminInput}
        />
      </div>
      <div>
        <label htmlFor="support-credit-reason" className={adminLabel}>
          Reason
        </label>
        <textarea
          id="support-credit-reason"
          name="reason"
          required
          minLength={3}
          maxLength={300}
          rows={2}
          placeholder="Why this goodwill credit is being granted"
          className={adminInput}
        />
      </div>
      <FormFeedback error={state.error} success={state.success} />
      <SubmitButton
        pendingLabel="Granting credit…"
        confirmMessage="Grant this store credit? It will be recorded in the immutable audit log."
      >
        <Gift size={15} aria-hidden="true" />
        Grant store credit
      </SubmitButton>
    </form>
  );
}

export default function SupportOrderActions({
  orderId,
  customerId,
  currentRiderId,
  riders,
  returns,
  canCancel,
  canReassign,
}: {
  orderId: string;
  customerId: string | null;
  currentRiderId: string | null;
  riders: Array<{ id: string; label: string }>;
  returns: Array<{
    id: string;
    status: string;
    refund_amount: number;
    type: string;
    reason: string;
  }>;
  canCancel: boolean;
  canReassign: boolean;
}) {
  return (
    <div className="space-y-4">
      {canReassign && (
        <section className={`${adminCard} p-4`}>
          <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
            <Bike size={16} aria-hidden="true" />
            Reassign delivery
          </h2>
          <p className="mb-3 mt-1 text-xs text-muted">
            Moves the order to another active rider. Trip-grouped orders are reassigned from the admin dispatch desk.
          </p>
          <ReassignForm
            orderId={orderId}
            currentRiderId={currentRiderId}
            riders={riders}
          />
        </section>
      )}

      {canCancel && (
        <section className={`${adminCard} p-4`}>
          <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
            <Ban size={16} aria-hidden="true" />
            Cancel with reason
          </h2>
          <p className="mb-3 mt-1 text-xs text-muted">
            Bounded support action. Only non-delivered, non-cancelled orders can be cancelled; reserved stock is released automatically.
          </p>
          <CancelForm orderId={orderId} />
        </section>
      )}

      {returns
        .filter((request) => request.status === "requested" || request.status === "approved")
        .map((request) => (
          <section key={request.id} className={`${adminCard} p-4`}>
            <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
              <RotateCcw size={16} aria-hidden="true" />
              Resolve {request.type === "return" ? "return" : "cancellation"}
            </h2>
            <p className="mb-3 mt-1 text-xs text-muted">
              {request.reason} · Current status: {request.status}
            </p>
            <ReturnDecisionForm
              returnId={request.id}
              orderId={orderId}
              status={request.status}
              refundAmount={Number(request.refund_amount)}
            />
          </section>
        ))}

      {customerId && (
        <section className={`${adminCard} p-4`}>
          <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
            <Gift size={16} aria-hidden="true" />
            Goodwill store credit
          </h2>
          <p className="mb-3 mt-1 text-xs text-muted">
            Bounded to ৳2,000 per grant. Admin payout approval, pricing and account changes stay outside the support role.
          </p>
          <GrantCreditForm customerId={customerId} orderId={orderId} />
        </section>
      )}

      <p className="flex items-start gap-1.5 text-[11px] text-muted">
        <Send size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
        Every action here is written to the immutable audit log with your account and role.
      </p>
    </div>
  );
}
