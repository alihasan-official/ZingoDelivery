import { BadgeCheck, Star } from "lucide-react";

export type ReviewStripItem = {
  id: string;
  overall_rating: number;
  comment: string;
  created_at: string;
};

function Stars({ rating }: { rating: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      role="img"
      aria-label={`${rating} out of 5 stars`}
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <Star
          key={index}
          size={13}
          aria-hidden="true"
          className={
            index < rating
              ? "fill-amber-400 text-amber-400"
              : "fill-surface-2 text-line"
          }
        />
      ))}
    </span>
  );
}

/**
 * Compact social-proof strip fed by real `order_reviews` rows.
 * Renders nothing when there is no review data (or RLS returns none),
 * so the home screen never shows fabricated testimonials.
 */
export default function ReviewsStrip({
  reviews,
}: {
  reviews: ReviewStripItem[];
}) {
  if (reviews.length === 0) {
    return null;
  }

  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <section aria-labelledby="customer-reviews" className="container-page pt-10">
      <p className="eyebrow">Customer reviews</p>
      <h2
        id="customer-reviews"
        className="mt-1 text-lg font-black tracking-tight text-content"
      >
        Recent deliveries, in their words
      </h2>

      <ul className="hide-scrollbar -mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 sm:mx-0 sm:px-0">
        {reviews.map((review) => (
          <li
            key={review.id}
            className="card flex w-[260px] shrink-0 snap-start flex-col gap-2 p-4 sm:w-[300px]"
          >
            <Stars rating={review.overall_rating} />
            <p className="line-clamp-3 text-sm leading-relaxed text-content">
              “{review.comment}”
            </p>
            <p className="mt-auto flex items-center gap-1.5 pt-1 text-[11px] font-semibold text-subtle">
              <BadgeCheck
                size={13}
                className="text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              Verified delivery
              <span aria-hidden="true">·</span>
              {dateFormat.format(new Date(review.created_at))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
