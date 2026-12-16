"use client";

import { Lock, Save, Send } from "lucide-react";
import { useActionState } from "react";

import {
  adminReply,
  updateSupportTicket,
} from "@/app/admin/support/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";
import type {
  SupportPriority,
  SupportTicketStatus,
} from "@/types/database";

const STATUSES: Array<{ value: SupportTicketStatus; label: string }> = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

const PRIORITIES: Array<{ value: SupportPriority; label: string }> = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const CATEGORIES = [
  { value: "general", label: "General" },
  { value: "order", label: "Order" },
  { value: "delivery", label: "Delivery" },
  { value: "refund", label: "Refund" },
  { value: "payment", label: "Payment" },
  { value: "account", label: "Account" },
];

export type AdminTicketAgent = { id: string; label: string };

export function AdminTicketReplyForm({
  ticketId,
  status,
  priority,
  assignedTo,
  agents,
}: {
  ticketId: string;
  status: SupportTicketStatus;
  priority: SupportPriority;
  assignedTo: string | null;
  agents: AdminTicketAgent[];
}) {
  const [state, action] = useActionState(adminReply, emptyFormState);

  return (
    <form action={action} className={`${adminCard} p-4 sm:p-5`}>
      <input type="hidden" name="ticket_id" value={ticketId} />
      <h2 className="text-sm font-black text-content">Reply or add internal note</h2>
      <p className="mt-1 text-xs text-muted">
        Public replies notify the customer in-app. Internal notes stay hidden from
        customers and are visible only to support and admin staff.
      </p>

      <div className="mt-3 space-y-2">
        <label htmlFor="admin-ticket-body" className={adminLabel}>
          Message
        </label>
        <textarea
          id="admin-ticket-body"
          name="body"
          required
          minLength={1}
          maxLength={2000}
          rows={4}
          placeholder="Write your reply or internal note…"
          className={adminInput}
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="admin-ticket-visibility" className={adminLabel}>
            Visibility
          </label>
          <select
            id="admin-ticket-visibility"
            name="is_internal"
            defaultValue="false"
            className={adminInput}
          >
            <option value="false">Public reply to customer</option>
            <option value="true">Internal note (staff only)</option>
          </select>
        </div>
        <div>
          <label htmlFor="admin-ticket-status" className={adminLabel}>
            Set status
          </label>
          <select
            id="admin-ticket-status"
            name="status"
            defaultValue={status}
            className={adminInput}
          >
            {STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="admin-ticket-priority" className={adminLabel}>
            Priority
          </label>
          <select
            id="admin-ticket-priority"
            name="priority"
            defaultValue={priority}
            className={adminInput}
          >
            {PRIORITIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="admin-ticket-assignee" className={adminLabel}>
            Assigned to
          </label>
          <select
            id="admin-ticket-assignee"
            name="assigned_to"
            defaultValue={assignedTo ?? ""}
            className={adminInput}
          >
            <option value="">Unassigned</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <FormFeedback error={state.error} success={state.success} />
      <div className="mt-3 flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Sending…">
          <Send size={15} aria-hidden="true" />
          Send
        </SubmitButton>
        <p className="flex items-center gap-1 text-[11px] text-muted">
          <Lock size={11} aria-hidden="true" />
          Internal notes never trigger a customer notification.
        </p>
      </div>
    </form>
  );
}

export function AdminTicketMetaForm({
  ticketId,
  status,
  priority,
  category,
  assignedTo,
  agents,
}: {
  ticketId: string;
  status: SupportTicketStatus;
  priority: SupportPriority;
  category: string;
  assignedTo: string | null;
  agents: AdminTicketAgent[];
}) {
  const [state, action] = useActionState(updateSupportTicket, emptyFormState);

  return (
    <form action={action} className={`${adminCard} p-4`}>
      <input type="hidden" name="ticket_id" value={ticketId} />
      <h2 className="text-sm font-black text-content">Ticket triage</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="admin-meta-status" className={adminLabel}>
            Status
          </label>
          <select
            id="admin-meta-status"
            name="status"
            defaultValue={status}
            className={adminInput}
          >
            {STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="admin-meta-priority" className={adminLabel}>
            Priority
          </label>
          <select
            id="admin-meta-priority"
            name="priority"
            defaultValue={priority}
            className={adminInput}
          >
            {PRIORITIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="admin-meta-category" className={adminLabel}>
            Category
          </label>
          <select
            id="admin-meta-category"
            name="category"
            defaultValue={category}
            className={adminInput}
          >
            {CATEGORIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="admin-meta-assignee" className={adminLabel}>
            Assigned to
          </label>
          <select
            id="admin-meta-assignee"
            name="assigned_to"
            defaultValue={assignedTo ?? ""}
            className={adminInput}
          >
            <option value="">Unassigned</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <FormFeedback error={state.error} success={state.success} />
      <div className="mt-3">
        <SubmitButton variant="secondary" pendingLabel="Saving…">
          <Save size={15} aria-hidden="true" />
          Save ticket fields
        </SubmitButton>
      </div>
    </form>
  );
}
