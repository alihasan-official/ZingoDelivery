"use client";

import { useEffect, useRef } from "react";

import { addOnlineSeconds } from "@/lib/rider/online-time";

/**
 * Records on-duty time while the rider is available and the panel is visible.
 * Renders nothing; the Earnings screen reads the persisted total.
 */
export default function RiderOnlineClock({ active }: { active: boolean }) {
  const lastTickRef = useRef<number | null>(null);

  useEffect(() => {
    if (!active) {
      lastTickRef.current = null;
      return;
    }

    const tick = () => {
      const now = Date.now();
      if (lastTickRef.current !== null) {
        const delta = Math.min(60, Math.round((now - lastTickRef.current) / 1000));
        if (delta > 0) {
          addOnlineSeconds(delta);
        }
      }
      lastTickRef.current = now;
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        tick();
      } else {
        tick();
        lastTickRef.current = null;
      }
    };

    tick();
    const interval = window.setInterval(tick, 15000);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      tick();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active]);

  return null;
}
