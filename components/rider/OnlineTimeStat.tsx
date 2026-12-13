"use client";

import { Clock3 } from "lucide-react";
import { useEffect, useState } from "react";

import {
  formatOnlineDuration,
  ONLINE_UPDATE_EVENT,
  readOnlineSeconds,
} from "@/lib/rider/online-time";

/** Live, device-measured on-duty time for the Earnings stat row. */
export default function OnlineTimeStat() {
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    const sync = () => setSeconds(readOnlineSeconds());
    sync();
    window.addEventListener(ONLINE_UPDATE_EVENT, sync);
    const interval = window.setInterval(sync, 30000);

    return () => {
      window.removeEventListener(ONLINE_UPDATE_EVENT, sync);
      window.clearInterval(interval);
    };
  }, []);

  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-muted">
        <Clock3 size={11} aria-hidden="true" />
        Online
      </p>
      <p
        className="mt-1 text-lg font-black tracking-tight text-content"
        aria-live="polite"
      >
        {seconds === null ? "—" : formatOnlineDuration(seconds)}
      </p>
      <p className="text-[10px] text-subtle">On duty today</p>
    </div>
  );
}
