"use client";

import { PlusCircle } from "lucide-react";
import { useActionState } from "react";

import { createMerchantSettlement } from "@/app/admin/settlements/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";

export default function SettlementForm({
  merchants,
  defaultStart,
  defaultEnd,
}: {
  merchants: Array<{ id: string; label: string }>;
  defaultStart: string;
  defaultEnd: string;
}) {
  const [state, action] = useActionState(createMerchantSettlement, emptyFormState);
  const disabled = merchants.length === 0;

  return (
    <form action={action} className={`${adminCard} p-4 sm:p-5`}>
      <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
        <PlusCircle size={16} aria-hidden="true" />
        Create settlement batch
      </h2>
      <p className="mt-1 text-xs text-muted">
        Gross sales are calculated from delivered orders in the chosen Dhaka date
        range. Commission uses the store&apos;s current rate; the batch starts pending
        approval.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <label htmlFor="settlement-merchant" className={adminLabel}>
            Merchant store
          </label>
          <select
            id="settlement-merchant"
            name="merchant_id"
            required
            disabled={disabled}
            defaultValue=""
            className={adminInput}
          >
            <option value="" disabled>
              Choose a store
            </option>
            {merchants.map((merchant) => (
              <option key={merchant.id} value={merchant.id}>
                {merchant.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="settlement-start" className={adminLabel}>
            Period start
          </label>
          <input
            id="settlement-start"
            name="period_start"
            type="date"
            required
            defaultValue={defaultStart}
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="settlement-end" className={adminLabel}>
            Period end
          </label>
          <input
            id="settlement-end"
            name="period_end"
            type="date"
            required
            defaultValue={defaultEnd}
            className={adminInput}
          />
        </div>
      </div>
      <FormFeedback error={state.error} success={state.success} />
      <div className="mt-4 flex justify-end">
        <SubmitButton pendingLabel="Calculating…" disabled={disabled}>
          <PlusCircle size={15} aria-hidden="true" />
          Create batch
        </SubmitButton>
      </div>
    </form>
  );
}
