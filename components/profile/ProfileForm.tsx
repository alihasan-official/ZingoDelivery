"use client";

import { Save } from "lucide-react";
import { useActionState } from "react";

import { saveProfile } from "@/app/profile/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
import { adminCard, adminInput, adminLabel } from "@/lib/ui/admin";
import type { ZoneRow } from "@/types/database";

export default function ProfileForm({
  email,
  defaults,
  zones,
}: {
  email: string;
  defaults: {
    fullName: string;
    phone: string;
    address: string;
    zoneId: string;
  };
  zones: Pick<ZoneRow, "id" | "name">[];
}) {
  const [state, formAction] = useActionState(saveProfile, emptyFormState);

  return (
    <form action={formAction} className={`${adminCard} p-5 sm:p-6`}>
      <h2 className="eyebrow">Account details</h2>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
        <div>
          <label htmlFor="profile-name" className={adminLabel}>
            Full name
          </label>
          <input
            id="profile-name"
            name="full_name"
            required
            minLength={2}
            maxLength={120}
            defaultValue={defaults.fullName}
            autoComplete="name"
            className={adminInput}
          />
        </div>

        <div>
          <label htmlFor="profile-email" className={adminLabel}>
            Email
          </label>
          <input
            id="profile-email"
            value={email}
            readOnly
            disabled
            className={adminInput}
          />
        </div>

        <div>
          <label htmlFor="profile-phone" className={adminLabel}>
            Mobile number
          </label>
          <input
            id="profile-phone"
            name="phone"
            type="tel"
            maxLength={20}
            defaultValue={defaults.phone}
            placeholder="01712345678"
            autoComplete="tel"
            className={adminInput}
          />
        </div>

        <div>
          <label htmlFor="profile-zone" className={adminLabel}>
            Default delivery zone
          </label>
          <select
            id="profile-zone"
            name="default_zone_id"
            defaultValue={defaults.zoneId}
            className={adminInput}
          >
            <option value="">No default zone</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="profile-address" className={adminLabel}>
            Default address
          </label>
          <textarea
            id="profile-address"
            name="default_address"
            rows={3}
            maxLength={500}
            defaultValue={defaults.address}
            placeholder="House, road, area, Chittagong"
            autoComplete="street-address"
            className={adminInput}
          />
        </div>
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <div className="mt-5 flex justify-end">
        <SubmitButton pendingLabel="Saving…" className="!rounded-2xl">
          <Save size={15} aria-hidden="true" />
          Save profile
        </SubmitButton>
      </div>
    </form>
  );
}
