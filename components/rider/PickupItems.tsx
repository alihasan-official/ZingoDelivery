"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";

import { setOrderItemPickedUp } from "@/app/rider/actions";
import { emptyFormState } from "@/lib/forms/types";

export type PickupItemRow = {
  id: string;
  name: string;
  quantity: number;
  item_status: string;
  purchased_at: string | null;
};

function signature(items: PickupItemRow[]): string {
  return items.map((item) => `${item.id}:${item.item_status}`).join("|");
}

export default function PickupItems({
  items,
  orderId,
  mapsHref,
}: {
  items: PickupItemRow[];
  orderId: string;
  mapsHref: string;
}) {
  const [localItems, setLocalItems] = useState<PickupItemRow[]>(items);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const signatureRef = useRef(signature(items));

  useEffect(() => {
    const next = signature(items);
    if (next !== signatureRef.current) {
      signatureRef.current = next;
      setLocalItems(items);
    }
  }, [items]);

  if (items.length === 0) {
    return null;
  }

  const allPicked =
    localItems.length > 0 &&
    localItems.every((item) => item.item_status === "purchased");

  const toggleItem = (item: PickupItemRow) => {
    if (pending) {
      return;
    }
    setError(null);
    const previous = localItems;
    setLocalItems((current) =>
      current.map((entry) =>
        entry.id === item.id ? { ...entry, item_status: "purchased" } : entry,
      ),
    );
    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("order_id", orderId);
        form.set("item_id", item.id);
        const result = await setOrderItemPickedUp(emptyFormState, form);
        if (result.error) {
          setLocalItems(previous);
          setError(result.error);
        }
      } catch {
        setLocalItems(previous);
        setError("Could not update this item. Check your connection and try again.");
      }
    });
  };

  return (
    <div className="space-y-2">
      {localItems.map((item) => {
        const picked = item.item_status === "purchased";
        return (
          <div
            key={item.id}
            className={`rounded-xl border px-3 py-2.5 ${
              picked
                ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40"
                : "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                    picked ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"
                  }`}
                >
                  {picked ? <Check size={13} /> : <span aria-hidden>·</span>}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                    {item.name}
                    <span className="text-[11px] font-normal normal-case">×{item.quantity}</span>
                  </p>
                </div>
              </div>
              {!picked ? (
                <button
                  type="button"
                  onClick={() => void toggleItem(item)}
                  disabled={pending}
                  className="shrink-0 rounded-full bg-amber-600 px-2.5 py-1 text-[11px] font-black text-white"
                >
                  Mark collected
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
      {error ? (
        <p className="text-[11px] leading-relaxed text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
      {allPicked ? (
        <p className="text-[11px] leading-relaxed text-muted">
          All items are collected.{" "}
          <a href={mapsHref} className="underline">
            Navigate to the customer
          </a>
          .
        </p>
      ) : null}
    </div>
  );
}
