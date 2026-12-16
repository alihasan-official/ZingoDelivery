"use client";

import { BadgeCheck, HandCoins } from "lucide-react";
import { useActionState } from "react";

import {
  approveMerchantSettlement,
  payMerchantSettlement,
} from "@/app/admin/settlements/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import type { MerchantSettlementStatus } from "@/types/database";

export default function SettlementActions({
  settlementId,
  status,
}: {
  settlementId: string;
  status: MerchantSettlementStatus;
}) {
  const [approveState, approveAction] = useActionState(
    approveMerchantSettlement,
    emptyFormState,
  );
  const [payState, payAction] = useActionState(
    payMerchantSettlement,
    emptyFormState,
  );

  if (status === "paid") {
    return (
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
        <BadgeCheck size={13} aria-hidden="true" />
        Payout completed
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <FormFeedback
        error={approveState.error ?? payState.error}
        success={approveState.success ?? payState.success}
      />
      {status === "pending" ? (
        <form action={approveAction}>
          <input type="hidden" name="settlement_id" value={settlementId} />
          <SubmitButton pendingLabel="Approving…" className="min-h-9 px-3 py-1.5 text-xs">
            <BadgeCheck size={14} aria-hidden="true" />
            Approve payout
          </SubmitButton>
        </form>
      ) : (
        <form action={payAction}>
          <input type="hidden" name="settlement_id" value={settlementId} />
          <SubmitButton
            variant="secondary"
            pendingLabel="Recording…"
            confirmMessage="Mark this settlement as paid out to the merchant? This finalises the batch."
            className="min-h-9 px-3 py-1.5 text-xs"
          >
            <HandCoins size={14} aria-hidden="true" />
            Mark as paid
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
