"use client";

import { Save } from "lucide-react";
import { useActionState } from "react";

import { saveMerchantStore } from "@/app/merchant/store/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";
import type { MerchantRow } from "@/types/database";

function jsonString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export default function MerchantStoreForm({ store }: { store: MerchantRow | null }) {
  const [state, action] = useActionState(saveMerchantStore, emptyFormState);
  const hours = store?.opening_hours;
  const hoursObject =
    hours && typeof hours === "object" && !Array.isArray(hours)
      ? (hours as Record<string, unknown>)
      : {};

  return (
    <form action={action} className="space-y-5">
      <section className={`${adminCard} p-4 sm:p-5`}>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
          Store identity
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="merchant-store-name" className={adminLabel}>
              Store name
            </label>
            <input
              id="merchant-store-name"
              name="store_name"
              required
              maxLength={120}
              defaultValue={store?.store_name ?? ""}
              placeholder="e.g. Dhaka Biryani House"
              className={adminInput}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="merchant-store-description" className={adminLabel}>
              Description
            </label>
            <textarea
              id="merchant-store-description"
              name="description"
              rows={3}
              maxLength={1200}
              defaultValue={store?.description ?? ""}
              placeholder="Tell customers what your store is known for."
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-store-phone" className={adminLabel}>
              Store phone
            </label>
            <input
              id="merchant-store-phone"
              name="phone"
              type="tel"
              maxLength={30}
              defaultValue={store?.phone ?? ""}
              placeholder="01XXXXXXXXX"
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-store-area" className={adminLabel}>
              Area
            </label>
            <input
              id="merchant-store-area"
              name="area"
              maxLength={120}
              defaultValue={store?.area ?? ""}
              placeholder="e.g. GEC Circle, Chittagong"
              className={adminInput}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="merchant-store-address" className={adminLabel}>
              Pickup address
            </label>
            <input
              id="merchant-store-address"
              name="address"
              maxLength={300}
              defaultValue={store?.address ?? ""}
              placeholder="Shop number, road, landmark"
              className={adminInput}
            />
          </div>
        </div>
      </section>

      <section className={`${adminCard} p-4 sm:p-5`}>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
          Preparation &amp; hours
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="merchant-store-prep" className={adminLabel}>
              Default prep time (minutes)
            </label>
            <input
              id="merchant-store-prep"
              name="prep_time_minutes"
              type="number"
              required
              min={0}
              max={240}
              step={1}
              defaultValue={store?.prep_time_minutes ?? 20}
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-store-open" className={adminLabel}>
              Opens at
            </label>
            <input
              id="merchant-store-open"
              name="open_time"
              type="time"
              defaultValue={jsonString(hoursObject.open)}
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-store-close" className={adminLabel}>
              Closes at
            </label>
            <input
              id="merchant-store-close"
              name="close_time"
              type="time"
              defaultValue={jsonString(hoursObject.close)}
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-store-days" className={adminLabel}>
              Open days
            </label>
            <input
              id="merchant-store-days"
              name="open_days"
              maxLength={120}
              defaultValue={jsonString(hoursObject.days)}
              placeholder="e.g. Sat–Thu"
              className={adminInput}
            />
          </div>
        </div>
      </section>

      <section className={`${adminCard} p-4 sm:p-5`}>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">
          Branding (optional)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="merchant-store-logo" className={adminLabel}>
              Logo URL
            </label>
            <input
              id="merchant-store-logo"
              name="logo_url"
              type="url"
              maxLength={1000}
              defaultValue={store?.logo_url ?? ""}
              placeholder="https://..."
              className={adminInput}
            />
          </div>
          <div>
            <label htmlFor="merchant-store-cover" className={adminLabel}>
              Cover image URL
            </label>
            <input
              id="merchant-store-cover"
              name="cover_url"
              type="url"
              maxLength={1000}
              defaultValue={store?.cover_url ?? ""}
              placeholder="https://..."
              className={adminInput}
            />
          </div>
        </div>
      </section>

      <FormFeedback error={state.error} success={state.success} />

      <div className="flex justify-end">
        <SubmitButton pendingLabel="Saving…">
          <Save size={15} aria-hidden="true" />
          Save store profile
        </SubmitButton>
      </div>
    </form>
  );
}
