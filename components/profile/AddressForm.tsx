"use client";

import { LocateFixed, MapPin, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";

import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState, type FormState } from "@/lib/forms/types";
import type { UserAddressRow } from "@/types/database";

type ZoneOption = { id: string; name: string };

export default function AddressForm({
  zones,
  initial,
  action,
  submitLabel,
}: {
  zones: ZoneOption[];
  initial?: UserAddressRow | null;
  action: (prevState: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState(action, emptyFormState);
  const handled = useRef<string | null>(null);

  const [lat, setLat] = useState(
    initial?.lat !== null && initial?.lat !== undefined
      ? String(initial.lat)
      : "",
  );
  const [lng, setLng] = useState(
    initial?.lng !== null && initial?.lng !== undefined
      ? String(initial.lng)
      : "",
  );
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (state.success && handled.current !== state.success) {
      handled.current = state.success;
      router.push("/profile/addresses");
      router.refresh();
    }
  }, [state.success, router]);

  const captureLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsMessage("This browser cannot capture GPS. You can pin it at checkout instead.");
      return;
    }

    setLocating(true);
    setGpsMessage(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(position.coords.latitude.toFixed(6));
        setLng(position.coords.longitude.toFixed(6));
        setGpsMessage("Current location captured. You can still adjust the pin at checkout.");
        setLocating(false);
      },
      () => {
        setGpsMessage("Location permission was not granted. You can pin it at checkout instead.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  };

  const clearLocation = () => {
    setLat("");
    setLng("");
    setGpsMessage(null);
  };

  const hasPin = lat !== "" && lng !== "";

  return (
    <form action={formAction} className="space-y-3">
      {initial && <input type="hidden" name="address_id" value={initial.id} />}
      <input type="hidden" name="lat" value={lat} />
      <input type="hidden" name="lng" value={lng} />

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="address-label" className="label">
            Label
          </label>
          <select
            id="address-label"
            name="label"
            defaultValue={initial?.label ?? "Home"}
            className="field-compact"
          >
            <option value="Home">Home</option>
            <option value="Work">Work</option>
            <option value="Other">Other</option>
          </select>
        </div>

        <div>
          <label htmlFor="address-zone" className="label">
            Zone
          </label>
          <select
            id="address-zone"
            name="zone_id"
            defaultValue={initial?.zone_id ?? ""}
            className="field-compact"
          >
            <option value="">Choose a zone</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="address-recipient" className="label">
            Recipient name
          </label>
          <input
            id="address-recipient"
            name="recipient_name"
            required
            minLength={2}
            maxLength={120}
            defaultValue={initial?.recipient_name ?? ""}
            autoComplete="name"
            className="field-compact"
          />
        </div>

        <div>
          <label htmlFor="address-phone" className="label">
            Mobile number
          </label>
          <input
            id="address-phone"
            name="phone"
            type="tel"
            required
            maxLength={20}
            defaultValue={initial?.phone ?? ""}
            autoComplete="tel"
            inputMode="tel"
            placeholder="01712345678"
            className="field-compact"
          />
        </div>
      </div>

      <div>
        <label htmlFor="address-text" className="label">
          Address
        </label>
        <textarea
          id="address-text"
          name="address_text"
          required
          rows={2}
          minLength={5}
          maxLength={500}
          defaultValue={initial?.address_text ?? ""}
          autoComplete="street-address"
          placeholder="House, road, landmark, area…"
          className="field-compact resize-y"
        />
      </div>

      <div>
        <label htmlFor="address-note" className="label">
          Delivery note <span className="text-subtle">(optional)</span>
        </label>
        <textarea
          id="address-note"
          name="delivery_note"
          rows={2}
          maxLength={300}
          defaultValue={initial?.delivery_note ?? ""}
          placeholder="Gate colour, floor, nearby landmark…"
          className="field-compact resize-y"
        />
      </div>

      <div className="rounded-2xl border border-line bg-surface-2/60 p-3">
        <p className="flex items-center gap-1.5 text-xs font-bold text-content">
          <MapPin size={13} aria-hidden="true" />
          Location pin
          <span className="font-medium text-subtle">(optional — checkout can pin it later)</span>
        </p>
        {hasPin ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200">
              Pin saved · {lat}, {lng}
            </span>
            <button
              type="button"
              onClick={clearLocation}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            >
              <X size={12} aria-hidden="true" />
              Clear pin
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={captureLocation}
            disabled={locating}
            className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-slate-700 disabled:opacity-60"
          >
            <LocateFixed size={14} aria-hidden="true" />
            {locating ? "Locating…" : "Capture current location"}
          </button>
        )}
        {gpsMessage && (
          <p className="mt-2 text-[11px] leading-relaxed text-muted">{gpsMessage}</p>
        )}
      </div>

      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-content">
        <input
          type="checkbox"
          name="is_default"
          defaultChecked={initial?.is_default ?? false}
          className="h-5 w-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
        />
        Use as my default address at checkout
      </label>

      <FormFeedback error={state.error} success={state.success} />

      <SubmitButton pendingLabel="Saving…" className="w-full sm:w-auto">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
