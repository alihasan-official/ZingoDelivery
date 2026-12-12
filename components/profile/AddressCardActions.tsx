"use client";

import { Star, Trash2 } from "lucide-react";

export default function AddressCardActions({
  addressId,
  isDefault,
  setDefaultAction,
  deleteAction,
}: {
  addressId: string;
  isDefault: boolean;
  setDefaultAction: (formData: FormData) => Promise<void>;
  deleteAction: (formData: FormData) => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!isDefault && (
        <form action={setDefaultAction}>
          <input type="hidden" name="address_id" value={addressId} />
          <button
            type="submit"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <Star size={13} aria-hidden="true" />
            Set default
          </button>
        </form>
      )}

      <form
        action={deleteAction}
        onSubmit={(event) => {
          if (
            !window.confirm(
              "Delete this saved address? This cannot be undone.",
            )
          ) {
            event.preventDefault();
          }
        }}
      >
        <input type="hidden" name="address_id" value={addressId} />
        <button
          type="submit"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 shadow-sm transition hover:bg-red-100"
        >
          <Trash2 size={13} aria-hidden="true" />
          Delete
        </button>
      </form>
    </div>
  );
}
