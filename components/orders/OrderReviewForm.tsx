"use client";

import { Star } from "lucide-react";
import { useActionState, useState } from "react";

import { submitReview } from "@/app/orders/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

function StarRow({
  name,
  label,
  value,
  onChange,
  optional,
}: {
  name: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  optional?: boolean;
}) {
  return (
    <div>
      <span className="label">
        {label}
        {optional && <span className="text-subtle"> (optional)</span>}
      </span>
      <input type="hidden" name={name} value={value === 0 ? "" : value} />
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} star${star === 1 ? "" : "s"}`}
            onClick={() => onChange(value === star && optional ? 0 : star)}
            className="hit-area inline-flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-brand-50 dark:hover:bg-brand-950/40"
          >
            <Star
              size={22}
              aria-hidden="true"
              className={
                star <= value
                  ? "fill-amber-400 text-amber-500"
                  : "text-slate-300 dark:text-slate-600"
              }
            />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function OrderReviewForm({ orderId }: { orderId: string }) {
  const [state, formAction] = useActionState(submitReview, emptyFormState);
  const [overall, setOverall] = useState(0);
  const [rider, setRider] = useState(0);

  return (
    <form action={formAction} className="card p-4 sm:p-5">
      <input type="hidden" name="order_id" value={orderId} />
      <h2 className="text-base font-black text-content">Rate this delivery</h2>
      <p className="mt-0.5 text-xs text-muted">
        Your rating helps us keep Chittagong deliveries fast and friendly.
      </p>

      <div className="mt-3 space-y-3">
        <StarRow name="overall_rating" label="Overall" value={overall} onChange={setOverall} />
        <StarRow name="rider_rating" label="Rider" value={rider} onChange={setRider} optional />
      </div>

      <div className="mt-3">
        <label htmlFor="review-comment" className="label">
          Comment <span className="text-subtle">(optional)</span>
        </label>
        <textarea
          id="review-comment"
          name="comment"
          rows={2}
          maxLength={500}
          placeholder="What was great, or what should we fix?"
          className="field resize-y"
        />
      </div>

      <FormFeedback error={state.error} success={state.success} />

      <SubmitButton pendingLabel="Sending…" className="w-full sm:w-auto">
        Send rating
      </SubmitButton>
    </form>
  );
}
