"use client";

import { Pause, Play, Trash2 } from "lucide-react";
import { useActionState } from "react";

import {
  deleteMerchantPromo,
  toggleMerchantPromo,
} from "@/app/merchant/promos/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

export default function MerchantPromoActions({
  promoId,
  isActive,
  canEdit,
}: {
  promoId: string;
  isActive: boolean;
  canEdit: boolean;
}) {
  const [toggleState, toggleAction] = useActionState(
    toggleMerchantPromo,
    emptyFormState,
  );
  const [deleteState, deleteAction] = useActionState(
    deleteMerchantPromo,
    emptyFormState,
  );

  if (!canEdit) {
    return (
      <p className="text-[11px] text-muted">Created by Zingo admin · read-only</p>
    );
  }

  return (
    <div className="space-y-2">
      <FormFeedback error={toggleState.error ?? deleteState.error} success={toggleState.success ?? deleteState.success} />
      <div className="flex flex-wrap gap-2">
        <form action={toggleAction}>
          <input type="hidden" name="promo_id" value={promoId} />
          <input type="hidden" name="next_active" value={isActive ? "false" : "true"} />
          <SubmitButton
            variant="secondary"
            pendingLabel="Updating…"
            className="min-h-8 px-2.5 py-1 text-xs"
          >
            {isActive ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            {isActive ? "Pause" : "Activate"}
          </SubmitButton>
        </form>
        <form action={deleteAction}>
          <input type="hidden" name="promo_id" value={promoId} />
          <SubmitButton
            variant="danger"
            pendingLabel="Deleting…"
            confirmMessage="Delete this promo code? This cannot be undone."
            className="min-h-8 px-2.5 py-1 text-xs"
          >
            <Trash2 size={13} aria-hidden="true" />
            Delete
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
