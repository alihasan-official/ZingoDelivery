"use client";

import { Power, UserMinus, UserPlus } from "lucide-react";
import { useActionState } from "react";

import { setRiderActive, setUserRole } from "@/app/admin/riders/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

export function PromoteToRiderForm({ userId }: { userId: string }) {
  const [state, formAction] = useActionState(setUserRole, emptyFormState);

  return (
    <form action={formAction}>
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="role" value="rider" />
      <SubmitButton variant="secondary" pendingLabel="Promoting…">
        <UserPlus size={14} aria-hidden="true" />
        Make rider
      </SubmitButton>
      <FormFeedback error={state.error} success={state.success} />
    </form>
  );
}

export function DemoteToCustomerForm({
  userId,
  label,
}: {
  userId: string;
  label: string;
}) {
  const [state, formAction] = useActionState(setUserRole, emptyFormState);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Move ${label} back to a customer account? They will lose rider access.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="role" value="customer" />
      <SubmitButton variant="secondary" pendingLabel="Updating…">
        <UserMinus size={14} aria-hidden="true" />
        Make customer
      </SubmitButton>
      <FormFeedback error={state.error} success={state.success} />
    </form>
  );
}

export function RiderActiveForm({
  userId,
  isActive,
  label,
}: {
  userId: string;
  isActive: boolean;
  label: string;
}) {
  const [state, formAction] = useActionState(setRiderActive, emptyFormState);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (
          isActive &&
          !window.confirm(
            `Suspend ${label}? They will not be able to open the rider console.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="next_active" value={isActive ? "false" : "true"} />
      <SubmitButton
        variant={isActive ? "danger" : "secondary"}
        pendingLabel="Updating…"
      >
        <Power size={14} aria-hidden="true" />
        {isActive ? "Suspend" : "Reactivate"}
      </SubmitButton>
      <FormFeedback error={state.error} success={state.success} />
    </form>
  );
}
