"use client";

import { Percent, Save } from "lucide-react";
import { useActionState } from "react";

import { saveMerchantPromo } from "@/app/merchant/promos/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";

export default function MerchantPromoForm() {
  const [state, action] = useActionState(saveMerchantPromo, emptyFormState);

  return (
    <form action={action} className={`${adminCard} p-4 sm:p-5`}>
      <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
        <Percent size={16} aria-hidden="true" />
        Create promo code
      </h2>
      <p className="mt-1 text-xs text-muted">
        Promo codes apply only to orders from your store. The discount comes out
        of your subtotal before commission.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="promo-code" className={adminLabel}>Code</label>
          <input
            id="promo-code"
            name="code"
            required
            maxLength={32}
            placeholder="e.g. BIRYANI10"
            autoCapitalize="characters"
            className={`${adminInput} uppercase`}
          />
        </div>
        <div>
          <label htmlFor="promo-type" className={adminLabel}>Discount type</label>
          <select id="promo-type" name="discount_type" className={adminInput} defaultValue="percent">
            <option value="percent">Percent off</option>
            <option value="fixed">Fixed ৳ off</option>
          </select>
        </div>
        <div>
          <label htmlFor="promo-value" className={adminLabel}>Discount value</label>
          <input
            id="promo-value"
            name="discount_value"
            type="number"
            required
            min={0.01}
            step="0.01"
            placeholder="10"
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="promo-min" className={adminLabel}>Minimum order (৳)</label>
          <input
            id="promo-min"
            name="min_order_amount"
            type="number"
            min={0}
            step="0.01"
            defaultValue={0}
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="promo-max" className={adminLabel}>Max discount (৳, optional)</label>
          <input
            id="promo-max"
            name="max_discount"
            type="number"
            min={0.01}
            step="0.01"
            placeholder="No cap"
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="promo-limit" className={adminLabel}>Usage limit (optional)</label>
          <input
            id="promo-limit"
            name="usage_limit"
            type="number"
            min={1}
            step={1}
            placeholder="Unlimited"
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="promo-start" className={adminLabel}>Starts (optional)</label>
          <input id="promo-start" name="starts_at" type="datetime-local" className={adminInput} />
        </div>
        <div>
          <label htmlFor="promo-end" className={adminLabel}>Ends (optional)</label>
          <input id="promo-end" name="ends_at" type="datetime-local" className={adminInput} />
        </div>
        <div>
          <label htmlFor="promo-description" className={adminLabel}>Description (optional)</label>
          <input
            id="promo-description"
            name="description"
            maxLength={200}
            placeholder="Shown at checkout"
            className={adminInput}
          />
        </div>
      </div>
      <FormFeedback error={state.error} success={state.success} />
      <div className="mt-4 flex justify-end">
        <SubmitButton pendingLabel="Saving…">
          <Save size={15} aria-hidden="true" />
          Create promo
        </SubmitButton>
      </div>
    </form>
  );
}
