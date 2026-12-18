"use client";

import { useEffect, useState } from "react";

const GPS_LEADER_LOCK = "zingodelivery-rider-gps-leader";
const RETRY_MS = 3000;

type Listener = () => void;

let started = false;
let isLeader = false;
let abortController: AbortController | null = null;
let retryTimer: number | null = null;
const listeners = new Set<Listener>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function setLeader(next: boolean) {
  if (isLeader === next) {
    return;
  }
  isLeader = next;
  notify();
}

function scheduleRetry() {
  if (retryTimer !== null || !started) {
    return;
  }
  if (typeof document !== "undefined" && document.visibilityState !== "visible") {
    return;
  }
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    void tryAcquire();
  }, RETRY_MS);
}

function onVisibilityChange(): void {
  if (!started) {
    return;
  }
  if (document.visibilityState === "visible") {
    void tryAcquire();
    return;
  }
  // Release leadership when this tab goes to the background so a visible
  // tab can take over instead of waiting on a throttled hidden publisher.
  abortController?.abort();
  abortController = null;
  setLeader(false);
}

async function tryAcquire(): Promise<void> {
  if (!started || isLeader) {
    return;
  }
  if (typeof document !== "undefined" && document.visibilityState !== "visible") {
    return;
  }

  if (typeof navigator === "undefined" || !("locks" in navigator)) {
    // Older browsers: keep today's behavior (each tab publishes). Modern
    // Android Chrome supports Web Locks and gets a single publisher.
    setLeader(true);
    return;
  }

  abortController?.abort();
  const controller = new AbortController();
  abortController = controller;

  try {
    await navigator.locks.request(
      GPS_LEADER_LOCK,
      { mode: "exclusive", ifAvailable: true, signal: controller.signal },
      async () => {
        if (!started || controller.signal.aborted) {
          return;
        }
        setLeader(true);
        await new Promise<void>((resolve) => {
          if (controller.signal.aborted) {
            resolve();
            return;
          }
          controller.signal.addEventListener("abort", () => resolve(), {
            once: true,
          });
        });
        setLeader(false);
      },
    );
  } catch {
    // AbortError on cleanup is expected.
  }

  if (started && !isLeader) {
    scheduleRetry();
  }
}

function startLeaderManager() {
  if (started) {
    return;
  }
  started = true;
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  void tryAcquire();
}

function teardownLeaderManager() {
  started = false;
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", onVisibilityChange);
  }
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }
  abortController?.abort();
  abortController = null;
  setLeader(false);
}

/**
 * Exactly one open rider tab publishes GPS. Other tabs still watch locally
 * for their own map, but their heartbeat calls are suppressed. Web Locks
 * makes the claim atomic across tabs; the module-level singleton means
 * multiple components in the same tab share one claim.
 */
export function useGpsTabLeader(): boolean {
  const [leader, setLeaderState] = useState(isLeader);

  useEffect(() => {
    const listener: Listener = () => setLeaderState(isLeader);
    listeners.add(listener);
    startLeaderManager();
    listener();

    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        teardownLeaderManager();
      }
    };
  }, []);

  return leader;
}
