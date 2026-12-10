"use client";

import { XCircle } from "lucide-react";
import { useActionState, useState } from "react";

import { cancelOrder } from "@/app/orders/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminInput, adminLabel } from "@/lib/ui/admin";

export default function CancelOrderForm({
  orderId,
  orderNumber,
}: {
  orderId: string;
  orderNumber: string;
}) {
  const [state, formAction] = useActionState(cancelOrder, emptyFormState);
  const [reason, setReason] = useState("");

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Cancel order ${orderNumber}? Reserved stock will be released.`,
          )
        ) {
          event.preventDefault();
        }
      }}
      className="rounded-2xl border border-red-200 bg-red-50/60 p-4"
    >
      <input type="hidden" name="order_id" value={orderId} />

      <p className="text-sm font-bold text-red-800">Cancel this order</p>
      <p className="mt-0.5 text-xs text-red-700">
        You can cancel while the order is still pending. This releases the
        reserved stock immediately.
      </p>

      <div className="mt-2">
        <label htmlFor="cancel-reason" className={adminLabel}>
          Reason
        </label>
        <input
          id="cancel-reason"
          name="reason"
          required
          minLength={3}
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. Ordered by mistake"
          className={adminInput}
        />
      </div>

      <FormFeedback error={state.error} />

      <div className="mt-3 flex justify-end">
        <SubmitButton variant="danger" pendingLabel="Cancelling…">
          <XCircle size={15} aria-hidden="true" />
          Cancel order
        </SubmitButton>
      </div>
    </form>
  );
}
