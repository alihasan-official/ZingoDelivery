"use client";

import { useActionState } from "react";

import { createTicket } from "@/app/support/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

export default function NewTicketForm({
  orders,
  preselectedOrder,
}: {
  orders: { id: string; order_number: string; status: string }[];
  preselectedOrder: string;
}) {
  const [state, formAction] = useActionState(createTicket, emptyFormState);

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <div>
        <label htmlFor="support-subject" className="label">
          Subject
        </label>
        <input
          id="support-subject"
          name="subject"
          required
          minLength={3}
          maxLength={120}
          placeholder="e.g. Missing item in my delivery"
          className="field"
        />
      </div>

      {orders.length > 0 && (
        <div>
          <label htmlFor="support-order" className="label">
            Related order <span className="text-subtle">(optional)</span>
          </label>
          <select
            id="support-order"
            name="order_id"
            defaultValue={preselectedOrder}
            className="field"
          >
            <option value="">Not about a specific order</option>
            {orders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.order_number} · {order.status}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label htmlFor="support-body" className="label">
          What happened?
        </label>
        <textarea
          id="support-body"
          name="body"
          required
          rows={4}
          maxLength={2000}
          placeholder="Tell us the details so we can help quickly…"
          className="field resize-y"
        />
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <SubmitButton pendingLabel="Sending…" className="w-full sm:w-auto">
        Send to support
      </SubmitButton>
    </form>
  );
}
