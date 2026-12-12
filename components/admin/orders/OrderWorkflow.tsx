"use client";

import { CheckCircle2, PackageCheck, Play, Save, XCircle } from "lucide-react";
import { useActionState, useState } from "react";

import {
  advanceTask,
  assignRider,
  cancelOrderAdmin,
  confirmOrder,
  markReadyForPickup,
  saveOrderCosts,
  startPreparing,
} from "@/app/admin/orders/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import {
  FULFILLMENT_ACTION_LABEL,
  NEXT_FULFILLMENT_STATUS,
} from "@/lib/orders/fulfillment";
import { adminInput, adminLabel } from "@/lib/ui/admin";
import type { FulfillmentStatus, OrderStatus } from "@/types/database";

export function TaskProgressForm({
  taskId,
  status,
}: {
  taskId: string;
  status: FulfillmentStatus;
}) {
  const [state, formAction] = useActionState(advanceTask, emptyFormState);
  const next = NEXT_FULFILLMENT_STATUS[status];

  return (
    <form action={formAction}>
      <input type="hidden" name="task_id" value={taskId} />
      {next ? (
        <SubmitButton variant="secondary" pendingLabel="Updating...">
          <PackageCheck size={14} aria-hidden="true" />
          {FULFILLMENT_ACTION_LABEL[status]}
        </SubmitButton>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900">
          <CheckCircle2 size={13} aria-hidden="true" />
          Packed
        </span>
      )}
      <FormFeedback error={state.error} success={state.success} />
    </form>
  );
}

export function OrderWorkflowActions({
  orderId,
  status,
  allPacked,
  taskCount,
}: {
  orderId: string;
  status: OrderStatus;
  allPacked: boolean;
  taskCount: number;
}) {
  const [confirmState, confirmAction] = useActionState(
    confirmOrder,
    emptyFormState,
  );
  const [preparingState, preparingAction] = useActionState(
    startPreparing,
    emptyFormState,
  );
  const [readyState, readyAction] = useActionState(
    markReadyForPickup,
    emptyFormState,
  );

  return (
    <div className="space-y-3">
      {status === "pending" && (
        <form action={confirmAction}>
          <input type="hidden" name="order_id" value={orderId} />
          <SubmitButton pendingLabel="Confirming...">
            <CheckCircle2 size={15} aria-hidden="true" />
            Confirm order
          </SubmitButton>
          <FormFeedback error={confirmState.error} />
        </form>
      )}

      {status === "confirmed" && (
        <form action={preparingAction}>
          <input type="hidden" name="order_id" value={orderId} />
          <SubmitButton pendingLabel="Starting...">
            <Play size={15} aria-hidden="true" />
            Start preparing
          </SubmitButton>
          <FormFeedback error={preparingState.error} />
        </form>
      )}

      {(status === "confirmed" || status === "preparing") && (
        <form action={readyAction}>
          <input type="hidden" name="order_id" value={orderId} />
          <SubmitButton
            variant="secondary"
            pendingLabel="Updating..."
            disabled={!allPacked}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            Mark ready for pickup
          </SubmitButton>
          {!allPacked && (
            <p className="mt-1 text-[11px] text-muted">
              {taskCount === 0
                ? "This order has no fulfillment tasks."
                : "All fulfillment tasks must be packed first."}
            </p>
          )}
          <FormFeedback error={readyState.error} success={readyState.success} />
        </form>
      )}
    </div>
  );
}

export function AssignRiderForm({
  orderId,
  currentRiderId,
  riders,
}: {
  orderId: string;
  currentRiderId: string | null;
  riders: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(assignRider, emptyFormState);

  return (
    <form action={formAction}>
      <input type="hidden" name="order_id" value={orderId} />

      <label htmlFor="assign-rider" className={adminLabel}>
        Assigned rider
      </label>
      <select
        id="assign-rider"
        name="rider_id"
        defaultValue={currentRiderId ?? ""}
        className={adminInput}
      >
        <option value="">Unassigned</option>
        {riders.map((rider) => (
          <option key={rider.id} value={rider.id}>
            {rider.label}
          </option>
        ))}
      </select>

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-2 flex justify-end">
        <SubmitButton variant="secondary" pendingLabel="Assigning...">
          <CheckCircle2 size={14} aria-hidden="true" />
          Save rider
        </SubmitButton>
      </div>
    </form>
  );
}

export function OrderCostsForm({
  orderId,
  packagingCost,
  riderCost,
}: {
  orderId: string;
  packagingCost: number;
  riderCost: number;
}) {
  const [state, formAction] = useActionState(saveOrderCosts, emptyFormState);

  return (
    <form action={formAction}>
      <input type="hidden" name="order_id" value={orderId} />

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="packaging-cost" className={adminLabel}>
            Packaging (৳)
          </label>
          <input
            id="packaging-cost"
            name="packaging_cost"
            type="number"
            required
            min={0}
            max={100_000}
            step="0.01"
            defaultValue={packagingCost}
            className={adminInput}
          />
        </div>

        <div>
          <label htmlFor="rider-cost" className={adminLabel}>
            Rider cost (৳)
          </label>
          <input
            id="rider-cost"
            name="rider_cost"
            type="number"
            required
            min={0}
            max={100_000}
            step="0.01"
            defaultValue={riderCost}
            className={adminInput}
          />
        </div>
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-2 flex justify-end">
        <SubmitButton variant="secondary" pendingLabel="Saving...">
          <Save size={14} aria-hidden="true" />
          Save costs
        </SubmitButton>
      </div>
    </form>
  );
}

export function CancelOrderPanel({
  orderId,
  orderNumber,
}: {
  orderId: string;
  orderNumber: string;
}) {
  const [state, formAction] = useActionState(cancelOrderAdmin, emptyFormState);
  const [reason, setReason] = useState("");

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Cancel ${orderNumber}? Reserved stock will be released.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="order_id" value={orderId} />

      <label htmlFor="admin-cancel-reason" className={adminLabel}>
        Cancellation reason
      </label>
      <input
        id="admin-cancel-reason"
        name="reason"
        required
        minLength={3}
        maxLength={300}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="e.g. Customer requested by phone"
        className={adminInput}
      />

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-2 flex justify-end">
        <SubmitButton variant="danger" pendingLabel="Cancelling...">
          <XCircle size={14} aria-hidden="true" />
          Cancel order
        </SubmitButton>
      </div>
    </form>
  );
}
