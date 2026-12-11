"use client";

import { Save } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { saveSupplier } from "@/app/admin/suppliers/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";
import type { SupplierRow } from "@/types/database";

export default function SupplierForm({
  supplier,
}: {
  supplier: SupplierRow | null;
}) {
  const [state, formAction] = useActionState(saveSupplier, emptyFormState);

  return (
    <form action={formAction} className={`${adminCard} mb-5 p-4 sm:p-5`}>
      {supplier && <input type="hidden" name="id" value={supplier.id} />}

      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-slate-900">
          {supplier ? "Edit supplier" : "Add supplier"}
        </h2>
        <Link
          href="/admin/suppliers"
          className="text-xs font-semibold text-slate-500 hover:text-slate-800"
        >
          Cancel
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="supplier-name" className={adminLabel}>
            Name
          </label>
          <input
            id="supplier-name"
            name="name"
            required
            maxLength={120}
            defaultValue={supplier?.name ?? ""}
            placeholder="e.g. Karim Traders"
            className={adminInput}
          />
        </div>

        <div>
          <label htmlFor="supplier-phone" className={adminLabel}>
            Phone
          </label>
          <input
            id="supplier-phone"
            name="phone"
            type="tel"
            maxLength={30}
            defaultValue={supplier?.phone ?? ""}
            placeholder="01712345678"
            className={adminInput}
          />
        </div>

        <div>
          <label htmlFor="supplier-area" className={adminLabel}>
            Chittagong area
          </label>
          <input
            id="supplier-area"
            name="area"
            maxLength={120}
            defaultValue={supplier?.area ?? ""}
            placeholder="e.g. Khatunganj"
            className={adminInput}
          />
        </div>

        <div>
          <label htmlFor="supplier-lat" className={adminLabel}>
            Latitude (optional)
          </label>
          <input
            id="supplier-lat"
            name="lat"
            type="number"
            step="any"
            inputMode="decimal"
            min={-90}
            max={90}
            defaultValue={supplier?.lat ?? ""}
            placeholder="22.3569"
            className={adminInput}
          />
        </div>

        <div>
          <label htmlFor="supplier-lng" className={adminLabel}>
            Longitude (optional)
          </label>
          <input
            id="supplier-lng"
            name="lng"
            type="number"
            step="any"
            inputMode="decimal"
            min={-180}
            max={180}
            defaultValue={supplier?.lng ?? ""}
            placeholder="91.7832"
            className={adminInput}
          />
        </div>

        <div className="sm:col-span-2">
          <p className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Add the dokan map pin so riders get a real road route to this pickup
            stop. Leave both blank to use the area name only.
          </p>
          <label htmlFor="supplier-notes" className={adminLabel}>
            Notes
          </label>
          <textarea
            id="supplier-notes"
            name="notes"
            rows={3}
            maxLength={2000}
            defaultValue={supplier?.notes ?? ""}
            placeholder="Sourcing terms, delivery days, contact person..."
            className={adminInput}
          />
        </div>
      </div>

      <FormFeedback error={state.error} />

      <div className="mt-4 flex justify-end">
        <SubmitButton pendingLabel="Saving...">
          <Save size={15} aria-hidden="true" />
          Save supplier
        </SubmitButton>
      </div>
    </form>
  );
}
