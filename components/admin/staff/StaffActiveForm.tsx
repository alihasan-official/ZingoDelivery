"use client";

import { Power } from "lucide-react";
import { useActionState } from "react";

import { setStaffActive } from "@/app/admin/staff/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

export default function StaffActiveForm({
  userId,
  isActive,
  label,
}: {
  userId: string;
  isActive: boolean;
  label: string;
}) {
  const [state, action] = useActionState(setStaffActive, emptyFormState);

  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (
          isActive &&
          !window.confirm(
            `Suspend ${label}? They will be signed out and cannot access the staff panel.`,
          )
        ) {
          event.preventDefault();
        }
      }}
      className="space-y-1.5"
    >
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="next_active" value={isActive ? "false" : "true"} />
      <SubmitButton
        variant={isActive ? "danger" : "secondary"}
        pendingLabel="Updating…"
        className="min-h-9 px-3 py-1.5 text-xs"
      >
        <Power size={14} aria-hidden="true" />
        {isActive ? "Suspend access" : "Reactivate access"}
      </SubmitButton>
      <FormFeedback error={state.error} success={state.success} />
    </form>
  );
}
