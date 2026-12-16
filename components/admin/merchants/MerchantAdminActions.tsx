"use client";

import { CheckCircle2, Percent, ShieldAlert, ShieldCheck } from "lucide-react";
import { useActionState } from "react";

import {
  setMerchantActive,
  setMerchantCommission,
  setMerchantSuspended,
} from "@/app/admin/merchants/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import {
  adminButtonSecondary,
  adminInput,
} from "@/lib/ui/admin";

export default function MerchantAdminActions({
  merchantId,
  isActive,
  isSuspended,
  commissionRate,
}: {
  merchantId: string;
  isActive: boolean;
  isSuspended: boolean;
  commissionRate: number;
}) {
  const [activeState, activeAction] = useActionState(setMerchantActive, emptyFormState);
  const [suspendState, suspendAction] = useActionState(setMerchantSuspended, emptyFormState);
  const [commissionState, commissionAction] = useActionState(
    setMerchantCommission,
    emptyFormState,
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <form action={activeAction}>
          <input type="hidden" name="merchant_id" value={merchantId} />
          <input type="hidden" name="next_active" value={isActive ? "false" : "true"} />
          <SubmitButton
            variant={isActive ? "secondary" : "primary"}
            pendingLabel="Updating…"
            confirmMessage={
              isActive
                ? "Deactivate this store? Its products will disappear from the storefront."
                : undefined
            }
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            {isActive ? "Deactivate store" : "Approve & activate"}
          </SubmitButton>
        </form>
        <form action={suspendAction}>
          <input type="hidden" name="merchant_id" value={merchantId} />
          <input type="hidden" name="next_suspended" value={isSuspended ? "false" : "true"} />
          <SubmitButton
            variant={isSuspended ? "secondary" : "danger"}
            pendingLabel="Updating…"
            confirmMessage={
              isSuspended
                ? undefined
                : "Suspend this store? It cannot accept orders or edit its catalog."
            }
          >
            {isSuspended ? (
              <ShieldCheck size={15} aria-hidden="true" />
            ) : (
              <ShieldAlert size={15} aria-hidden="true" />
            )}
            {isSuspended ? "Lift suspension" : "Suspend store"}
          </SubmitButton>
        </form>
      </div>

      <form action={commissionAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="merchant_id" value={merchantId} />
        <div className="w-32">
          <label htmlFor={`commission-${merchantId}`} className="label flex items-center gap-1">
            <Percent size={12} aria-hidden="true" />
            Commission %
          </label>
          <input
            id={`commission-${merchantId}`}
            name="commission_rate"
            type="number"
            min={0}
            max={100}
            step="0.01"
            defaultValue={commissionRate}
            className={adminInput}
          />
        </div>
        <SubmitButton variant="secondary" pendingLabel="Saving…" className={adminButtonSecondary}>
          Save rate
        </SubmitButton>
      </form>

      <FormFeedback
        error={activeState.error ?? suspendState.error ?? commissionState.error}
        success={activeState.success ?? suspendState.success ?? commissionState.success}
      />
    </div>
  );
}
