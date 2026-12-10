"use client";

import { Power, Save } from "lucide-react";
import { useActionState } from "react";

import { saveZone, toggleZone } from "@/app/admin/zones/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import StatusPill from "@/components/admin/StatusPill";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";
import type { ZoneRow } from "@/types/database";

export default function ZoneCard({ zone }: { zone: ZoneRow }) {
  const [state, formAction] = useActionState(saveZone, emptyFormState);

  return (
    <div className={`${adminCard} p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">{zone.name}</h2>
            <StatusPill tone={zone.is_open ? "emerald" : "slate"}>
              {zone.is_open ? "Open" : "Closed"}
            </StatusPill>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {zone.areas_description || "No areas description"}
          </p>
        </div>

        <form action={toggleZone}>
          <input type="hidden" name="id" value={zone.id} />
          <input
            type="hidden"
            name="next_open"
            value={zone.is_open ? "false" : "true"}
          />
          <SubmitButton variant="secondary" pendingLabel="Updating...">
            <Power size={14} aria-hidden="true" />
            {zone.is_open ? "Close zone" : "Open zone"}
          </SubmitButton>
        </form>
      </div>

      <form action={formAction} className="mt-4">
        <input type="hidden" name="id" value={zone.id} />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={adminLabel}>Base fee (৳)</label>
            <input
              name="base_fee"
              type="number"
              required
              min={0}
              step="0.01"
              defaultValue={Number(zone.base_fee)}
              className={adminInput}
            />
          </div>

          <div>
            <label className={adminLabel}>Per-km rate (৳)</label>
            <input
              name="per_km_rate"
              type="number"
              required
              min={0}
              step="0.01"
              defaultValue={Number(zone.per_km_rate)}
              className={adminInput}
            />
          </div>

          <div>
            <label className={adminLabel}>Minimum order (৳)</label>
            <input
              name="min_order_amount"
              type="number"
              required
              min={0}
              step="0.01"
              defaultValue={Number(zone.min_order_amount)}
              className={adminInput}
            />
          </div>

          <div>
            <label className={adminLabel}>Free delivery from (৳)</label>
            <input
              name="free_delivery_min"
              type="number"
              min={0}
              step="0.01"
              defaultValue={
                zone.free_delivery_min === null
                  ? ""
                  : Number(zone.free_delivery_min)
              }
              placeholder="Optional"
              className={adminInput}
            />
          </div>

          <div>
            <label className={adminLabel}>Hub latitude</label>
            <input
              name="hub_lat"
              type="number"
              required
              min={-90}
              max={90}
              step="0.000001"
              defaultValue={Number(zone.hub_lat)}
              className={adminInput}
            />
          </div>

          <div>
            <label className={adminLabel}>Hub longitude</label>
            <input
              name="hub_lng"
              type="number"
              required
              min={-180}
              max={180}
              step="0.000001"
              defaultValue={Number(zone.hub_lng)}
              className={adminInput}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className={adminLabel}>Areas description</label>
            <textarea
              name="areas_description"
              rows={2}
              maxLength={2000}
              defaultValue={zone.areas_description ?? ""}
              placeholder="Neighbourhoods covered by this zone"
              className={adminInput}
            />
          </div>
        </div>

        <FormFeedback error={state.error} success={state.success} />

        <div className="mt-3 flex justify-end">
          <SubmitButton pendingLabel="Saving...">
            <Save size={14} aria-hidden="true" />
            Save zone
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}
