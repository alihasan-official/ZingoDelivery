"use client";

import { Power } from "lucide-react";

import { setAvailability } from "@/app/rider/actions";

export default function AvailabilityToggle({
  available,
}: {
  available: boolean;
}) {
  return (
    <form
      action={setAvailability}
      className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 shadow-sm ${
        available
          ? "border-emerald-200 bg-emerald-50"
          : "border-slate-200 bg-white"
      }`}
    >
      <input type="hidden" name="available" value={available ? "false" : "true"} />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-black text-slate-900">
          <Power
            size={15}
            aria-hidden="true"
            className={available ? "text-emerald-600" : "text-slate-400"}
          />
          {available ? "You are on duty" : "You are off duty"}
        </p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
          {available
            ? "Pool orders can be claimed. Turn off duty when you need a break."
            : "New pool orders cannot be claimed. Active deliveries still show above."}
        </p>
      </div>
      <button
        type="submit"
        role="switch"
        aria-checked={available}
        aria-label={available ? "Go off duty" : "Go on duty"}
        className={`relative h-8 w-[52px] shrink-0 rounded-full transition ${
          available ? "bg-emerald-600" : "bg-slate-300"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
            available ? "right-1" : "left-1"
          }`}
        />
      </button>
    </form>
  );
}
