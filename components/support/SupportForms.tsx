"use client";

import { useActionState, type ReactNode } from "react";

import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState, type FormState } from "@/lib/forms/types";

export default function ReplyForm({
  action,
  ticketId,
  pendingLabel,
  submitLabel,
  children,
}: {
  action: (prevState: FormState, formData: FormData) => Promise<FormState>;
  ticketId: string;
  pendingLabel: string;
  submitLabel: string;
  children?: ReactNode;
}) {
  const [state, formAction] = useActionState(action, emptyFormState);

  return (
    <form action={formAction} className="mt-3 space-y-2">
      <input type="hidden" name="ticket_id" value={ticketId} />
      <label htmlFor="support-reply" className="label">
        Your message
      </label>
      <textarea
        id="support-reply"
        name="body"
        required
        rows={3}
        minLength={1}
        maxLength={2000}
        placeholder="Write a message…"
        className="field resize-y"
      />
      {children}
      <FormFeedback error={state.error} success={state.success} />
      <SubmitButton pendingLabel={pendingLabel} className="w-full sm:w-auto">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
