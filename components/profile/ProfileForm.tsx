"use client";

import { MapPin, Save, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { saveProfile } from "@/app/profile/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";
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
    <form action={formAction} className="space-y-4">
      <section className="card p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
            <UserRound size={16} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-black text-content">Account details</h2>
            <p className="text-xs text-muted">
              Used to sign in and contact you about orders.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-name" className="label">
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
              className="field"
            />
          </div>

          <div>
            <label htmlFor="profile-email" className="label">
              Email
            </label>
            <input
              id="profile-email"
              value={email}
              readOnly
              aria-describedby="profile-email-hint"
              className="field cursor-default bg-surface-2 text-muted"
            />
            <p id="profile-email-hint" className="hint">
              Used to log in. To change your email,{" "}
              <Link
                href="/support"
                className="font-semibold text-brand-700 underline underline-offset-2 dark:text-brand-300"
              >
                contact support
              </Link>
              .
            </p>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="profile-phone" className="label">
              Mobile number
            </label>
            <input
              id="profile-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              maxLength={20}
              defaultValue={defaults.phone}
              placeholder="01712345678"
              autoComplete="tel"
              className="field"
            />
            <p className="hint">Riders call this number on delivery day.</p>
          </div>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300">
            <MapPin size={16} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-black text-content">
              Delivery defaults
            </h2>
            <p className="text-xs text-muted">
              Prefills your address and zone at checkout.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-zone" className="label">
              Default delivery zone
            </label>
            <select
              id="profile-zone"
              name="default_zone_id"
              defaultValue={defaults.zoneId}
              className="field"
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
            <label htmlFor="profile-address" className="label">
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
              className="field"
            />
          </div>
        </div>
      </section>

      <FormFeedback error={state.error} success={state.success} />

      <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="inline-flex items-center gap-1.5 text-[11px] leading-relaxed text-subtle">
          <ShieldCheck
            size={13}
            className="shrink-0 text-brand-600 dark:text-brand-400"
            aria-hidden="true"
          />
          Only Zingo uses these details to deliver your orders.
        </p>
        <SubmitButton
          pendingLabel="Saving…"
          className="min-h-11 shrink-0 !rounded-2xl px-5"
        >
          <Save size={15} aria-hidden="true" />
          Save profile
        </SubmitButton>
      </div>
    </form>
  );
}
