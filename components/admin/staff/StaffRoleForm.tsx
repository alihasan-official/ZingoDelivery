"use client";

import { ShieldCheck } from "lucide-react";
import { useActionState } from "react";

import { assignStaffRole } from "@/app/admin/staff/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminInput } from "@/lib/ui/admin";
import type { UserRole } from "@/types/database";

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: "customer", label: "Customer" },
  { value: "rider", label: "Rider" },
  { value: "merchant", label: "Merchant" },
  { value: "support", label: "Support agent" },
  { value: "admin", label: "Admin" },
];

export default function StaffRoleForm({
  userId,
  currentRole,
  isSelf,
}: {
  userId: string;
  currentRole: UserRole;
  isSelf: boolean;
}) {
  const [state, action] = useActionState(assignStaffRole, emptyFormState);

  if (isSelf) {
    return (
      <p className="text-[11px] font-medium text-muted">
        This is your account. Another admin must change your role.
      </p>
    );
  }

  return (
    <form
      action={action}
      className="space-y-1.5"
      onSubmit={(event) => {
        const form = event.currentTarget;
        const select = form.elements.namedItem("role");
        const nextRole = select instanceof HTMLSelectElement ? select.value : "";
        if (
          nextRole &&
          nextRole !== currentRole &&
          !window.confirm(
            `Change this account's role from ${currentRole} to ${nextRole}? Access to panels changes immediately.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="user_id" value={userId} />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`staff-role-${userId}`} className="sr-only">
          Role
        </label>
        <select
          id={`staff-role-${userId}`}
          name="role"
          defaultValue={currentRole}
          className={`${adminInput} min-h-9 w-36 py-1.5 text-xs`}
        >
          {ROLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <SubmitButton
          variant="secondary"
          pendingLabel="Saving…"
          className="min-h-9 px-3 py-1.5 text-xs"
        >
          <ShieldCheck size={14} aria-hidden="true" />
          Set role
        </SubmitButton>
      </div>
      <FormFeedback error={state.error} success={state.success} />
    </form>
  );
}
