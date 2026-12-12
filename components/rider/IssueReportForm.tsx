"use client";

import { ChevronDown, Flag } from "lucide-react";
import { useActionState } from "react";

import { reportDeliveryIssue } from "@/app/rider/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

export default function IssueReportForm({ orderId }: { orderId: string }) {
  const [state, formAction] = useActionState(reportDeliveryIssue, emptyFormState);

  return (
    <details className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 shadow-sm dark:border-amber-900 dark:bg-amber-950/40">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 px-4 py-3.5 text-sm font-bold text-amber-900 [&::-webkit-details-marker]:hidden">
        <Flag size={16} aria-hidden="true" className="shrink-0 text-amber-600" />
        Report a delivery problem
        <ChevronDown size={16} aria-hidden="true" className="ml-auto shrink-0" />
      </summary>

      <form action={formAction} className="border-t border-amber-200 px-4 py-3.5 dark:border-amber-900">
        <input type="hidden" name="order_id" value={orderId} />
        <p className="text-xs leading-relaxed text-amber-800">
          Customer not answering, wrong pin, damaged item, payment trouble —
          tell admin right away. The order status does not change.
        </p>

        <div className="mt-3">
          <label htmlFor="issue-category" className="label">
            What happened?
          </label>
          <select id="issue-category" name="category" required className="field" defaultValue="">
            <option value="" disabled>
              Choose one…
            </option>
            <option value="customer_unavailable">Customer unavailable / not answering</option>
            <option value="wrong_address">Wrong or unclear address / pin</option>
            <option value="item_issue">Item damaged or missing</option>
            <option value="payment_issue">Payment / COD problem</option>
            <option value="accident">Accident or vehicle problem</option>
            <option value="other">Other</option>
          </select>
        </div>

        <div className="mt-3">
          <label htmlFor="issue-note" className="label">
            Details <span className="text-subtle">(optional)</span>
          </label>
          <textarea
            id="issue-note"
            name="note"
            rows={2}
            maxLength={500}
            placeholder="e.g. Called 3 times, gate locked…"
            className="field resize-y"
          />
        </div>

        <FormFeedback error={state.error} success={state.success} />

        <SubmitButton pendingLabel="Sending…" className="w-full sm:w-auto">
          Send report to admin
        </SubmitButton>
      </form>
    </details>
  );
}
