"use client";

import { ChevronDown, XCircle } from "lucide-react";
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
    <details className="card group overflow-hidden">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-3.5 text-sm font-bold text-content [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2">
          <XCircle
            size={16}
            className="text-red-600 dark:text-red-400"
            aria-hidden="true"
          />
          Cancel this order
        </span>
        <ChevronDown
          size={16}
          className="text-subtle transition group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>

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
        className="border-t border-line p-4"
      >
        <input type="hidden" name="order_id" value={orderId} />

        <p className="text-xs leading-relaxed text-muted">
          You can cancel while the order is still pending. This releases the
          reserved stock immediately.
        </p>

        <div className="mt-3">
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

        <div className="mt-3">
          <SubmitButton
            variant="danger"
            pendingLabel="Cancelling…"
            className="min-h-[44px] w-full !rounded-2xl"
          >
            <XCircle size={15} aria-hidden="true" />
            Cancel order
          </SubmitButton>
        </div>
      </form>
    </details>
  );
}
