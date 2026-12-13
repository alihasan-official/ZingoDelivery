"use client";

import { Check, ChevronDown, MapPin, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { formatBdt } from "@/lib/utils/format";

export type DeliveryAreaZone = {
  id: string;
  name: string;
  areas_description: string | null;
  is_open: boolean;
  min_order_amount: number;
  free_delivery_min: number | null;
};

const STORAGE_KEY = "zingo-delivery-area-v1";

/**
 * "Deliver to" selector over the live zones table. The choice is kept
 * in localStorage for display only — checkout still confirms the exact
 * zone/address (with pin) before placing the order, so the existing
 * order logic is untouched. Closed zones are listed but not selectable.
 */
export default function DeliveryAreaSelector({
  zones,
}: {
  zones: DeliveryAreaZone[];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored && zones.some((zone) => zone.id === stored && zone.is_open)) {
        setSelectedId(stored);
      }
    } catch {
      // storage unavailable (private mode) — selector stays display-only
    }
  }, [zones]);

  useEffect(() => {
    if (!open) {
      return;
    }
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const selected = zones.find((zone) => zone.id === selectedId) ?? null;

  function choose(id: string) {
    setSelectedId(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // ignore — display-only preference
    }
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="hit-area group flex min-h-11 items-center gap-2 rounded-2xl px-2 py-1.5 text-left transition hover:bg-surface-2"
      >
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-950/60 dark:text-brand-300 dark:ring-brand-900">
          <MapPin size={17} aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-subtle">
            Deliver to
          </span>
          <span className="flex items-center gap-1 text-sm font-black leading-tight text-content">
            <span className="max-w-[10rem] truncate sm:max-w-xs">
              {selected ? selected.name : "Select delivery area"}
            </span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className="shrink-0 text-subtle transition group-hover:text-muted"
            />
          </span>
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[80]" role="presentation">
          <button
            type="button"
            aria-label="Close delivery areas"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select delivery area"
            className="animate-sheet-up absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-3xl bg-surface p-4 shadow-lift sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-black tracking-tight text-content">
                  Delivery areas
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Pick your neighbourhood to see its minimum order and free
                  delivery threshold. You confirm the exact address at
                  checkout.
                </p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close delivery areas"
                className="hit-area inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition hover:bg-surface-2 hover:text-content"
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>

            {zones.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
                Delivery areas are being updated. Please check back shortly.
              </p>
            ) : (
              <ul className="space-y-2">
                {zones.map((zone) => {
                  const isSelected = zone.id === selectedId;
                  return (
                    <li key={zone.id}>
                      <button
                        type="button"
                        disabled={!zone.is_open}
                        onClick={() => choose(zone.id)}
                        aria-pressed={isSelected}
                        className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                          isSelected
                            ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:bg-brand-950/50"
                            : "border-line bg-surface hover:border-brand-300 hover:bg-surface-2 dark:hover:border-brand-800"
                        } ${zone.is_open ? "" : "cursor-not-allowed opacity-55"}`}
                      >
                        <span
                          className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                            isSelected
                              ? "bg-brand-600 text-white"
                              : "bg-surface-2 text-subtle ring-1 ring-inset ring-line"
                          }`}
                        >
                          {isSelected ? (
                            <Check size={13} aria-hidden="true" />
                          ) : (
                            <MapPin size={13} aria-hidden="true" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-content">
                              {zone.name}
                            </span>
                            {zone.is_open ? (
                              <span className="badge bg-brand-100 text-brand-800 dark:bg-brand-900/70 dark:text-brand-200">
                                Open
                              </span>
                            ) : (
                              <span className="badge bg-surface-2 text-subtle ring-1 ring-inset ring-line">
                                Paused
                              </span>
                            )}
                          </span>
                          {zone.areas_description && (
                            <span className="mt-0.5 block truncate text-xs text-muted">
                              {zone.areas_description}
                            </span>
                          )}
                          <span className="mt-1 block text-[11px] font-medium text-subtle">
                            Min order {formatBdt(Number(zone.min_order_amount))}
                            {zone.free_delivery_min !== null &&
                              ` · Free delivery over ${formatBdt(Number(zone.free_delivery_min))}`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}
