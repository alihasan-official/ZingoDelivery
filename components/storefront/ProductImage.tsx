"use client";

import { Package } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Product image with a clean placeholder fallback when the URL is empty
 * or the stored object fails to load (deleted/renamed blob), instead of
 * a broken-image icon. `fallback` lets the card show a category icon
 * inside its pale image well, matching the reference design.
 */
export default function ProductImage({
  src,
  alt,
  className = "h-full w-full object-cover",
  iconSize = 30,
  eager = false,
  fallback,
  fallbackClassName = "bg-surface-2 text-subtle",
}: {
  src: string | null;
  alt: string;
  className?: string;
  iconSize?: number;
  eager?: boolean;
  fallback?: ReactNode;
  fallbackClassName?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <span
        className={`flex h-full w-full items-center justify-center ${fallbackClassName}`}
        aria-hidden="true"
      >
        {fallback ?? <Package size={iconSize} />}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
