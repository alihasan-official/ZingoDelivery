"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import type { StorefrontBannerRow } from "@/types/database";

/**
 * Horizontally snapping promo banner carousel. No autoplay: motion is only
 * triggered by the shopper, which keeps it predictable and accessible.
 */
export default function BannerCarousel({
  banners,
}: {
  banners: StorefrontBannerRow[];
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);

  if (banners.length === 0) {
    return null;
  }

  function scrollTo(nextIndex: number) {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    const clamped = Math.max(0, Math.min(banners.length - 1, nextIndex));
    scroller.scrollTo({
      left: clamped * scroller.clientWidth,
      behavior: "smooth",
    });
    setIndex(clamped);
  }

  function handleScroll() {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientWidth === 0) {
      return;
    }
    const next = Math.round(scroller.scrollLeft / scroller.clientWidth);
    if (next !== index && next >= 0 && next < banners.length) {
      setIndex(next);
    }
  }

  return (
    <section
      aria-label="Promotions"
      aria-roledescription="carousel"
      className="container-page pt-5"
    >
      <div className="relative overflow-hidden rounded-3xl border border-line bg-surface-2 shadow-soft">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {banners.map((banner, bannerIndex) => {
            const content = (
              <div className="relative aspect-[16/10] w-full overflow-hidden sm:aspect-[16/7] lg:aspect-[16/5]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={banner.image_url}
                  alt=""
                  loading={bannerIndex === 0 ? "eager" : "lazy"}
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-950/40 to-slate-950/10" />
                <div className="absolute inset-0 flex flex-col justify-end gap-2 p-5 sm:justify-center sm:p-8 lg:p-10">
                  <div className="max-w-xl">
                    <h2 className="text-2xl font-black leading-tight tracking-tight text-white drop-shadow-sm sm:text-3xl lg:text-4xl">
                      {banner.title}
                    </h2>
                    {banner.subtitle && (
                      <p className="mt-1.5 line-clamp-2 text-xs font-medium text-white/90 sm:text-sm">
                        {banner.subtitle}
                      </p>
                    )}
                    {banner.cta_label && (
                      <span className="mt-3 inline-flex min-h-10 items-center rounded-full bg-white px-4 text-xs font-black text-slate-900 shadow-sm sm:text-sm">
                        {banner.cta_label}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );

            return (
              <div
                key={banner.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${bannerIndex + 1} of ${banners.length}`}
                className="w-full shrink-0 snap-center"
              >
                {banner.link_url ? (
                  /^https?:\/\//i.test(banner.link_url) ? (
                    <a
                      href={banner.link_url}
                      className="block"
                      rel="noopener noreferrer"
                    >
                      {content}
                    </a>
                  ) : (
                    <Link href={banner.link_url} className="block">
                      {content}
                    </Link>
                  )
                ) : (
                  content
                )}
              </div>
            );
          })}
        </div>

        {banners.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => scrollTo(index - 1)}
              disabled={index === 0}
              aria-label="Previous promotion"
              className="absolute left-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-slate-900 shadow-sm backdrop-blur transition hover:bg-white disabled:opacity-0 sm:flex"
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollTo(index + 1)}
              disabled={index === banners.length - 1}
              aria-label="Next promotion"
              className="absolute right-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-slate-900 shadow-sm backdrop-blur transition hover:bg-white disabled:opacity-0 sm:flex"
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
            <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
              {banners.map((banner, dotIndex) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => scrollTo(dotIndex)}
                  aria-label={`Go to promotion ${dotIndex + 1}`}
                  aria-current={dotIndex === index ? "true" : undefined}
                  className={`hit-area h-2 rounded-full transition-all ${
                    dotIndex === index
                      ? "w-5 bg-white"
                      : "w-2 bg-white/55 hover:bg-white/80"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
