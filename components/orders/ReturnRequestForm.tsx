"use client";

import { ChevronDown, RotateCcw } from "lucide-react";
import { useActionState } from "react";

import { requestReturn } from "@/app/orders/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

export default function ReturnRequestForm({
  orderId,
}: {
  orderId: string;
}) {
  const [state, formAction] = useActionState(requestReturn, emptyFormState);

  return (
    <details className="card group overflow-hidden">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-3.5 text-sm font-bold text-content [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2">
          <RotateCcw
            size={16}
            className="text-brand-600 dark:text-brand-400"
            aria-hidden="true"
          />
          Request a return
        </span>
        <ChevronDown
          size={16}
          className="text-subtle transition group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>

      <form action={formAction} className="border-t border-line p-4">
        <input type="hidden" name="order_id" value={orderId} />

        <p className="text-xs leading-relaxed text-muted">
          Tell us what went wrong with this delivered order. Our team reviews
          every request within 24 hours.
        </p>

        <div className="mt-3">
          <label htmlFor="return-reason" className="label">
            Reason
          </label>
          <textarea
            id="return-reason"
            name="reason"
            required
            rows={3}
            minLength={5}
            maxLength={500}
            placeholder="e.g. Item was damaged on arrival"
            className="field"
          />
        </div>

        <FormFeedback error={state.error} success={state.success} />

        <div className="mt-3">
          <SubmitButton
            variant="secondary"
            pendingLabel="Sending request…"
            className="min-h-[44px] w-full !rounded-2xl"
          >
            <RotateCcw size={15} aria-hidden="true" />
            Submit return request
          </SubmitButton>
        </div>
      </form>
    </details>
  );
}
