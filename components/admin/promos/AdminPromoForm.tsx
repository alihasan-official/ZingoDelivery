"use client";

import { Percent, Save } from "lucide-react";
import { useActionState } from "react";

import { createAdminPromo } from "@/app/admin/promos/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";

export default function AdminPromoForm() {
  const [state, action] = useActionState(createAdminPromo, emptyFormState);

  return (
    <form action={action} className={`${adminCard} p-4 sm:p-5`}>
      <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
        <Percent size={16} aria-hidden="true" />
        Create global promo code
      </h2>
      <p className="mt-1 text-xs text-muted">
        Global codes work on any platform or merchant order that meets the minimum.
        Merchant-funded codes are created from the merchant panel.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="admin-promo-code" className={adminLabel}>Code</label>
          <input
            id="admin-promo-code"
            name="code"
            required
            maxLength={32}
            placeholder="e.g. ZINGO100"
            autoCapitalize="characters"
            className={`${adminInput} uppercase`}
          />
        </div>
        <div>
          <label htmlFor="admin-promo-type" className={adminLabel}>Discount type</label>
          <select id="admin-promo-type" name="discount_type" className={adminInput} defaultValue="fixed">
            <option value="fixed">Fixed ৳ off</option>
            <option value="percent">Percent off</option>
          </select>
        </div>
        <div>
          <label htmlFor="admin-promo-value" className={adminLabel}>Discount value</label>
          <input
            id="admin-promo-value"
            name="discount_value"
            type="number"
            required
            min={0.01}
            step="0.01"
            placeholder="100"
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="admin-promo-min" className={adminLabel}>Minimum order (৳)</label>
          <input
            id="admin-promo-min"
            name="min_order_amount"
            type="number"
            min={0}
            step="0.01"
            defaultValue={0}
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="admin-promo-max" className={adminLabel}>Max discount (৳, optional)</label>
          <input
            id="admin-promo-max"
            name="max_discount"
            type="number"
            min={0.01}
            step="0.01"
            placeholder="No cap"
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="admin-promo-limit" className={adminLabel}>Usage limit (optional)</label>
          <input
            id="admin-promo-limit"
            name="usage_limit"
            type="number"
            min={1}
            step={1}
            placeholder="Unlimited"
            className={adminInput}
          />
        </div>
        <div>
          <label htmlFor="admin-promo-start" className={adminLabel}>Starts (optional)</label>
          <input id="admin-promo-start" name="starts_at" type="datetime-local" className={adminInput} />
        </div>
        <div>
          <label htmlFor="admin-promo-end" className={adminLabel}>Ends (optional)</label>
          <input id="admin-promo-end" name="ends_at" type="datetime-local" className={adminInput} />
        </div>
        <div>
          <label htmlFor="admin-promo-description" className={adminLabel}>Description (optional)</label>
          <input
            id="admin-promo-description"
            name="description"
            maxLength={200}
            placeholder="Shown at checkout"
            className={adminInput}
          />
        </div>
      </div>
      <FormFeedback error={state.error} success={state.success} />
      <div className="mt-4 flex justify-end">
        <SubmitButton pendingLabel="Creating…">
          <Save size={15} aria-hidden="true" />
          Create global promo
        </SubmitButton>
      </div>
    </form>
  );
}
