"use client";

import { Loader2, LocateFixed, MapPin } from "lucide-react";
import { useEffect, useState } from "react";

type CheckState =
  | { status: "checking" }
  | { status: "ready" }
  | { status: "unsupported"; reason: string }
  | { status: "located"; label: string }
  | { status: "error"; reason: string };

/**
 * Functional location-services check for this device/browser: secure context,
 * geolocation support, and an on-demand live fix. Live customer sharing only
 * runs during an active delivery while this panel is in the foreground.
 */
export default function LocationStatusRow() {
  const [state, setState] = useState<CheckState>({ status: "checking" });

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    if (!window.isSecureContext) {
      setState({
        status: "unsupported",
        reason: "needs HTTPS",
      });
      return;
    }

    if (!("geolocation" in navigator)) {
      setState({
        status: "unsupported",
        reason: "not supported in this browser",
      });
      return;
    }

    setState({ status: "ready" });
  }, []);

  function test_fix() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return;
    }

    setState({ status: "checking" });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const accuracy = Number.isFinite(position.coords.accuracy)
          ? `±${Math.round(position.coords.accuracy)}m`
          : "accuracy unknown";
        setState({
          status: "located",
          label: `${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)} · ${accuracy}`,
        });
      },
      (error) => {
        setState({
          status: "error",
          reason:
            error.code === error.PERMISSION_DENIED
              ? "Permission denied — allow location for Zingo in browser settings."
              : "No fix yet — step outdoors and try again.",
        });
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  const subtitle =
    state.status === "checking"
      ? "Checking this device…"
      : state.status === "ready"
        ? "Available — tap Test to verify a live fix"
        : state.status === "located"
          ? `Live fix works: ${state.label}`
          : state.status === "unsupported"
            ? `Unavailable here (${state.reason})`
            : state.reason;

  const testing = state.status === "checking";

  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
        <MapPin size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-content">
          Location services
        </span>
        <span className="block text-[11px] leading-relaxed text-muted">
          {subtitle}
        </span>
        <span className="block text-[10px] leading-relaxed text-subtle">
          Shared live only during an active delivery, while this panel is open.
        </span>
      </span>
      <button
        type="button"
        onClick={test_fix}
        disabled={testing || state.status === "unsupported"}
        className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-[11px] font-black text-content transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {testing ? (
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        ) : (
          <LocateFixed size={13} aria-hidden="true" />
        )}
        {testing ? "Testing…" : "Test"}
      </button>
    </div>
  );
}
