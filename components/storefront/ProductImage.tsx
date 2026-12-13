"use client";

import { Package } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Product image with a clean placeholder fallback when the URL is empty
 * or the stored object fails to load (deleted/renamed blob), instead of
 * a broken-image icon.
 */
export default function ProductImage({
  src,
  alt,
  className = "h-full w-full object-cover",
  iconSize = 30,
  eager = false,
}: {
  src: string | null;
  alt: string;
  className?: string;
  iconSize?: number;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <span
        className="flex h-full w-full items-center justify-center bg-surface-2 text-subtle"
        aria-hidden="true"
      >
        <Package size={iconSize} />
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
