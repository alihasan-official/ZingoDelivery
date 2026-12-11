"use client";

import { MapPin, Save } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { saveSupplier } from "@/app/admin/suppliers/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import type { MapPoint } from "@/components/map/mapConfig";
import DeliveryMap from "@/components/maps/DeliveryMap";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";
import type { SupplierRow } from "@/types/database";

// Local constant so the admin form does not bundle Leaflet outside the
// dynamically imported map.
const SUPPLIER_MAP_CENTER: MapPoint = { lat: 22.3569, lng: 91.7832 };

export default function SupplierForm({
  supplier,
}: {
  supplier: SupplierRow | null;
}) {
  const [state, formAction] = useActionState(saveSupplier, emptyFormState);
  const initialPoint: MapPoint | null =
    supplier && supplier.lat !== null && supplier.lng !== null
      ? { lat: supplier.lat, lng: supplier.lng }
      : null;
  const [point, setPoint] = useState<MapPoint | null>(initialPoint);

  return (
    <form action={formAction} className={`${adminCard} mb-5 p-4 sm:p-5`}>
      {supplier && <input type="hidden" name="id" value={supplier.id} />}
      <input type="hidden" name="lat" value={point?.lat ?? ""} />
      <input type="hidden" name="lng" value={point?.lng ?? ""} />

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

        <div className="sm:col-span-2">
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

        <details className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <MapPin size={15} aria-hidden="true" />
              Map location
            </span>
            <span className="text-[11px] font-bold text-slate-500">
              {point
                ? `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`
                : "Not pinned"}
            </span>
          </summary>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            Pin the shop so riders get accurate pickup stops. Optional, but
            supplier stops without a pin are skipped in route navigation.
          </p>
          <div className="mt-2">
            <DeliveryMap
              hub={SUPPLIER_MAP_CENTER}
              value={point}
              onChange={setPoint}
            />
          </div>
        </details>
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
