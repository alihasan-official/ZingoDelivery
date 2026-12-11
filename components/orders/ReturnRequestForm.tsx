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
    <details className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-bold text-slate-900 [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2">
          <RotateCcw size={16} className="text-brand-600" aria-hidden="true" />
          Request a return
        </span>
        <ChevronDown
          size={16}
          className="text-slate-400 transition group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>

      <form action={formAction} className="border-t border-slate-100 p-4">
        <input type="hidden" name="order_id" value={orderId} />

        <p className="text-xs text-slate-600">
          Tell us what went wrong with this delivered order. Our team reviews
          every request within 24 hours.
        </p>

        <div className="mt-3">
          <label
            htmlFor="return-reason"
            className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500"
          >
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
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-200"
          />
        </div>

        <FormFeedback error={state.error} success={state.success} />

        <div className="mt-3">
          <SubmitButton
            variant="secondary"
            pendingLabel="Sending request…"
            className="min-h-[44px] w-full rounded-xl text-sm text-slate-800"
          >
            <RotateCcw size={15} aria-hidden="true" />
            Submit return request
          </SubmitButton>
        </div>
      </form>
    </details>
  );
}
