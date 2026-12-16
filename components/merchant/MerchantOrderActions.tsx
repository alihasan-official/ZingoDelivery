"use client";

import { CheckCircle2, ChefHat, PackageCheck, XCircle } from "lucide-react";
import { useActionState, useState } from "react";

import {
  acceptMerchantOrder,
  advanceMerchantOrder,
  rejectMerchantOrder,
} from "@/app/merchant/orders/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminInput, adminLabel } from "@/lib/ui/admin";

export default function MerchantOrderActions({
  orderId,
  status,
  defaultPrepMinutes,
}: {
  orderId: string;
  status: string;
  defaultPrepMinutes: number;
}) {
  const [acceptState, acceptAction] = useActionState(
    acceptMerchantOrder,
    emptyFormState,
  );
  const [advanceState, advanceAction] = useActionState(
    advanceMerchantOrder,
    emptyFormState,
  );
  const [rejectState, rejectAction] = useActionState(
    rejectMerchantOrder,
    emptyFormState,
  );
  const [showReject, setShowReject] = useState(false);

  return (
    <div className="space-y-4">
      {status === "pending" && (
        <form action={acceptAction} className="space-y-3">
          <input type="hidden" name="order_id" value={orderId} />
          <div>
            <label htmlFor="merchant-prep" className={adminLabel}>
              Preparation time (minutes)
            </label>
            <input
              id="merchant-prep"
              name="prep_minutes"
              type="number"
              required
              min={0}
              max={240}
              defaultValue={defaultPrepMinutes}
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-note" className={adminLabel}>
              Note for customer / rider (optional)
            </label>
            <textarea
              id="merchant-note"
              name="note"
              rows={2}
              maxLength={300}
              placeholder="e.g. Packing now, ready in 20 minutes"
              className={adminInput}
            />
          </div>
          <FormFeedback error={acceptState.error} success={acceptState.success} />
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingLabel="Accepting…">
              <CheckCircle2 size={15} aria-hidden="true" />
              Accept order
            </SubmitButton>
            <button
              type="button"
              onClick={() => setShowReject((value) => !value)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-bold text-red-700 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <XCircle size={15} aria-hidden="true" />
              Reject order
            </button>
          </div>
        </form>
      )}

      {status === "confirmed" && (
        <form action={advanceAction}>
          <input type="hidden" name="order_id" value={orderId} />
          <input type="hidden" name="to_status" value="preparing" />
          <FormFeedback error={advanceState.error} success={advanceState.success} />
          <SubmitButton pendingLabel="Updating…">
            <ChefHat size={15} aria-hidden="true" />
            Start preparing
          </SubmitButton>
        </form>
      )}

      {(status === "confirmed" || status === "preparing") && (
        <form action={advanceAction}>
          <input type="hidden" name="order_id" value={orderId} />
          <input type="hidden" name="to_status" value="ready_for_pickup" />
          <SubmitButton variant="secondary" pendingLabel="Updating…">
            <PackageCheck size={15} aria-hidden="true" />
            Mark ready for pickup
          </SubmitButton>
        </form>
      )}

      {status === "confirmed" && (
        <button
          type="button"
          onClick={() => setShowReject((value) => !value)}
          className="text-xs font-bold text-red-700 underline-offset-2 hover:underline dark:text-red-300"
        >
          Reject this order instead
        </button>
      )}

      {showReject && (status === "pending" || status === "confirmed") && (
        <form action={rejectAction} className="space-y-2 rounded-2xl border border-red-200 bg-red-50/60 p-3 dark:border-red-900 dark:bg-red-950/20">
          <input type="hidden" name="order_id" value={orderId} />
          <label htmlFor="merchant-reject-reason" className={adminLabel}>
            Rejection reason
          </label>
          <textarea
            id="merchant-reject-reason"
            name="reason"
            required
            rows={2}
            minLength={3}
            maxLength={300}
            placeholder="e.g. Out of stock for one item"
            className={adminInput}
          />
          <FormFeedback error={rejectState.error} success={rejectState.success} />
          <SubmitButton
            variant="danger"
            pendingLabel="Rejecting…"
            confirmMessage="Reject this order and release reserved stock?"
          >
            Confirm rejection
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
