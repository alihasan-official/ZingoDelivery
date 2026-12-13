import { ArrowRight } from "lucide-react";
import Link from "next/link";

/**
 * Storefront section heading with an optional "View all / See all" action.
 * Mirrors the reference design: heavy left-aligned title, compact green
 * link on the right. The link keeps a 44px touch target even though the
 * visible text is small.
 */
export default function SectionHeader({
  title,
  actionHref,
  actionLabel,
  className = "",
}: {
  title: string;
  actionHref?: string;
  actionLabel?: string;
  className?: string;
}) {
  return (
    <div
      className={`mb-4 flex items-end justify-between gap-3 ${className}`}
    >
      <h2 className="text-xl font-extrabold tracking-tight text-content sm:text-2xl">
        {title}
      </h2>
      {actionHref && actionLabel ? (
        <Link
          href={actionHref}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-extrabold text-brand-700 transition hover:text-brand-900 dark:text-brand-300 dark:hover:text-brand-200 sm:text-sm"
        >
          {actionLabel}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}
