"use client";

import { Check, ChevronDown, MapPin, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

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
const DISMISSED_KEY = "zingo-delivery-area-dismissed-v1";

/**
 * "Deliver to" selector over the live zones table. The choice is kept
 * in localStorage for display only — checkout still confirms the exact
 * zone/address (with pin) before placing the order, so the existing
 * order logic is untouched. Closed zones are listed but not selectable.
 * On the homepage the sheet auto-expands when no zone has been picked
 * yet (session dismissal remembered if closed without picking).
 *
 * The sheet is rendered through a portal on document.body: HomeTopBar
 * uses backdrop-blur, and a backdrop-filter ancestor becomes the
 * containing block for fixed descendants — without the portal the
 * "full-screen" overlay is trapped inside the ~100px sticky bar, the
 * zone list clips, and it cannot scroll (the Android bug reported by
 * shoppers). The panel itself is a fixed-height flex column (header
 * pinned, list scrolls) capped at 85vh with a dvh override via
 * `.sheet-max-h`, so older WebViews without dvh still get a capped,
 * scrollable sheet instead of an unbounded bottom-anchored panel.
 */
export default function DeliveryAreaSelector({
  zones,
}: {
  zones: DeliveryAreaZone[];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const autoCheckedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Auto-expand on the homepage: with no delivery zone picked yet, the
  // sheet opens by itself so the shopper selects their zone up front
  // (free-delivery progress in the cart keys off this choice).
  // Dismissing without picking is remembered for the session only, so
  // it does not re-open on every in-app navigation; a fresh session
  // (or clearing site data) asks again until a zone is chosen.
  useEffect(() => {
    if (autoCheckedRef.current) {
      return;
    }
    autoCheckedRef.current = true;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }
    if (stored && zones.some((zone) => zone.id === stored && zone.is_open)) {
      setSelectedId(stored);
      return;
    }
    let dismissed = false;
    try {
      dismissed = window.sessionStorage.getItem(DISMISSED_KEY) === "1";
    } catch {
      dismissed = false;
    }
    if (!dismissed && zones.length > 0) {
      setOpen(true);
    }
  }, [zones]);

  function dismiss() {
    try {
      window.sessionStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // storage unavailable — sheet simply closes for this mount
    }
    setOpen(false);
  }

  useEffect(() => {
    if (!open) {
      return;
    }
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        dismiss();
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      triggerRef.current?.focus();
    };
  }, [open]);

  const selected = zones.find((zone) => zone.id === selectedId) ?? null;
  const isOpen = zones.some((zone) => zone.is_open);

  function choose(id: string) {
    setSelectedId(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
      window.sessionStorage.removeItem(DISMISSED_KEY);
    } catch {
      // ignore — display-only preference
    }
    setOpen(false);
  }

  const sheet =
    open && mounted ? (
      <div className="fixed inset-0 z-[100]" role="presentation">
        <button
          type="button"
          aria-label="Close delivery areas"
          onClick={dismiss}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />
        <div
          id="delivery-area-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Select delivery area"
          className="animate-sheet-up sheet-max-h fixed inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-3xl bg-surface shadow-lift sm:inset-0 sm:m-auto sm:h-fit sm:w-full sm:max-w-md sm:rounded-3xl"
        >
          <div className="flex shrink-0 items-start justify-between gap-3 px-4 pb-3 pt-4">
            <div className="min-w-0">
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
              onClick={dismiss}
              aria-label="Close delivery areas"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition hover:bg-surface-2 hover:text-content active:scale-95"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          <div className="touch-pan-y min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-1 sm:pb-4">
              {zones.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
                  Delivery areas are being updated. Please check back
                  shortly.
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
                          className={`flex min-h-11 w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                            isSelected
                              ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:bg-brand-950/50"
                              : "border-line bg-surface hover:border-brand-300 hover:bg-surface-2 dark:hover:border-brand-800"
                          } ${zone.is_open ? "" : "cursor-not-allowed opacity-55"}`}
                        >
                          <span
                            className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                              isSelected
                                ? "bg-brand-700 text-white"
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
                              Min order{" "}
                              {formatBdt(Number(zone.min_order_amount))}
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
        </div>
      </div>
    ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="delivery-area-sheet"
        className="group flex min-h-[78px] w-full items-center gap-3 rounded-3xl bg-[#eaf4ef] px-4 py-3 text-left transition hover:bg-[#e1f0e8] active:scale-[0.995] dark:bg-brand-950/50 dark:hover:bg-brand-950/70"
      >
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/75 text-brand-700 ring-1 ring-inset ring-brand-200/60 dark:bg-brand-900/60 dark:text-brand-300 dark:ring-brand-800">
          <MapPin size={20} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-800/80 dark:text-brand-200/80">
              Deliver to
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] ${
                isOpen
                  ? "bg-brand-100/80 text-brand-800 dark:bg-brand-900/60 dark:text-brand-200"
                  : "bg-amber-100/80 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isOpen ? "bg-brand-600" : "bg-amber-500"
                }`}
              />
              {isOpen ? "Open" : "Paused"}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-lg font-extrabold leading-tight text-content min-[400px]:text-xl">
            {selected ? selected.name : "Select your Chittagong area"}
          </span>
        </span>
        <ChevronDown
          size={20}
          aria-hidden="true"
          className="shrink-0 text-brand-700 transition group-hover:translate-y-0.5 dark:text-brand-300"
        />
      </button>

      {sheet ? createPortal(sheet, document.body) : null}
    </>
  );
}
