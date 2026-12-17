"use client";

import { useState, type ReactNode } from "react";

const LOGO_SRC = "/images/zingo-logo.png";
const ICON_SRC = "/images/zingo-icon.png";

/**
 * Zingo brand lockup. The logo artwork contains white elements, so callers
 * must place it on the deep forest-green (#0B3B24) container this component
 * renders. Falls back to the app icon + bold "Zingo" text if the logo image
 * ever fails to load, and to plain text if that fails too.
 */
export default function BrandLogo({
  imgClassName = "h-9 sm:h-[42px]",
  iconOnly = false,
}: {
  imgClassName?: string;
  /** Render just the square app-icon mark (for narrow headers where the
   *  full lockup would crowd out navigation controls). */
  iconOnly?: boolean;
}) {
  const [stage, setStage] = useState<0 | 1 | 2>(0);

  if (stage === 2) {
    return (
      <span className="font-display text-lg font-extrabold tracking-tight text-white">
        Zingo
      </span>
    );
  }

  if (iconOnly) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={ICON_SRC}
        alt="ZingoDelivery"
        width={36}
        height={36}
        onError={() => setStage(2)}
        className={`${imgClassName} shrink-0 rounded-[8px] object-contain`}
      />
    );
  }

  if (stage === 1) {
    return (
      <span className="inline-flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={ICON_SRC}
          alt=""
          width={36}
          height={36}
          onError={() => setStage(2)}
          className="h-9 w-9 shrink-0 rounded-[10px] object-contain"
        />
        <span className="font-display text-lg font-extrabold tracking-tight text-white">
          Zingo
        </span>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={LOGO_SRC}
      alt="ZingoDelivery"
      width={1620}
      height={640}
      onError={() => setStage(1)}
      className={`${imgClassName} w-auto shrink-0 object-contain`}
    />
  );
}

/**
 * Compact storefront header lockup: the green app-icon tile plus a dark
 * green "ZingoDelivery" wordmark, matching the reference design. The
 * wordmark is hidden on the narrowest phones so the controls never crowd
 * it out (the parent link still carries the accessible brand name).
 */
export function BrandWordmark({ className = "" }: { className?: string }) {
  const [failed, setFailed] = useState(false);

  return (
    <span className={`inline-flex items-center gap-2 sm:gap-2.5 ${className}`}>
      {failed ? (
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-800 text-base font-black text-white">
          Z
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={ICON_SRC}
          alt=""
          width={40}
          height={40}
          onError={() => setFailed(true)}
          className="h-10 w-10 shrink-0 rounded-xl object-contain"
        />
      )}
      <span className="hidden font-display text-[19px] font-extrabold tracking-[-0.03em] text-brand-900 dark:text-brand-100 min-[430px]:inline">
        ZingoDelivery
      </span>
    </span>
  );
}

/** Deep forest-green rounded container the white logo artwork pops against. */
export function BrandPill({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-2xl bg-brand-forest px-3 py-1.5 shadow-sm ${className}`}
    >
      {children}
    </span>
  );
}
