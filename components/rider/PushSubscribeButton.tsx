"use client";

import { Bell, BellOff, BellRing } from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import {
  deletePushSubscription,
  savePushSubscription,
} from "@/app/rider/actions";
import { emptyFormState } from "@/lib/forms/types";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

type Notice = { tone: "error" | "success"; text: string } | null;

export default function PushSubscribeButton({
  publicKey,
}: {
  publicKey: string;
}) {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [denied, setDenied] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    const isSupported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    if (!isSupported) {
      return;
    }
    setSupported(true);
    setDenied(Notification.permission === "denied");
    void navigator.serviceWorker
      .getRegistration()
      .then(async (registration) => {
        if (!registration || cancelled) {
          return;
        }
        const subscription = await registration.pushManager.getSubscription();
        if (!cancelled) {
          setSubscribed(Boolean(subscription));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!publicKey || !supported) {
    return null;
  }

  const subscribe = () => {
    startTransition(async () => {
      setNotice(null);
      try {
        const registration = await navigator.serviceWorker.register("/sw.js");
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setDenied(permission === "denied");
          setNotice({
            tone: "error",
            text: "Notification permission was not granted. Allow notifications for Zingo in your browser settings, then try again.",
          });
          return;
        }
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
        const json = subscription.toJSON();
        const p256dh = json.keys?.p256dh;
        const auth = json.keys?.auth;
        if (!json.endpoint || !p256dh || !auth) {
          setNotice({
            tone: "error",
            text: "This phone did not return a complete subscription. Try again.",
          });
          return;
        }
        const form = new FormData();
        form.set("endpoint", json.endpoint);
        form.set("p256dh", p256dh);
        form.set("auth", auth);
        form.set("user_agent", navigator.userAgent);
        const result = await savePushSubscription(emptyFormState, form);
        if (result.error) {
          setNotice({ tone: "error", text: result.error });
          return;
        }
        setSubscribed(true);
        setNotice({
          tone: "success",
          text: "Order alerts are on for this phone.",
        });
      } catch {
        setNotice({
          tone: "error",
          text: "Could not turn on alerts on this phone. Check your connection and try again.",
        });
      }
    });
  };

  const unsubscribe = () => {
    startTransition(async () => {
      setNotice(null);
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          const form = new FormData();
          form.set("endpoint", subscription.endpoint);
          const result = await deletePushSubscription(emptyFormState, form);
          if (result.error) {
            setNotice({ tone: "error", text: result.error });
            return;
          }
          await subscription.unsubscribe();
        }
        setSubscribed(false);
        setNotice({
          tone: "success",
          text: "Order alerts are off for this phone.",
        });
      } catch {
        setNotice({
          tone: "error",
          text: "Could not turn off alerts on this phone. Try again.",
        });
      }
    });
  };

  return (
    <div
      className={`rounded-2xl border p-3.5 shadow-sm ${
        subscribed
          ? "border-brand-200 bg-brand-50 dark:border-brand-900 dark:bg-brand-950/50"
          : "border-line bg-surface"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
              subscribed
                ? "bg-brand-600 text-white"
                : "bg-surface-2 text-brand-700"
            }`}
          >
            {subscribed ? (
              <BellRing size={16} aria-hidden="true" />
            ) : (
              <Bell size={16} aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-black text-content">
              Order alerts on this phone
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              {subscribed
                ? "New pool orders and assignments ping this phone even when Zingo is closed."
                : denied
                  ? "Notifications are blocked for Zingo in this browser. Allow them in site settings, then turn alerts on."
                  : "Get a notification when a new pool order appears or admin assigns you a delivery."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={subscribed ? unsubscribe : subscribe}
          disabled={pending}
          className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold shadow-sm transition disabled:opacity-60 ${
            subscribed
              ? "border border-line bg-surface text-muted hover:bg-surface-2"
              : "bg-brand-600 text-white hover:bg-brand-700"
          }`}
        >
          {subscribed ? (
            <BellOff size={14} aria-hidden="true" />
          ) : (
            <BellRing size={14} aria-hidden="true" />
          )}
          {pending
            ? "Working…"
            : subscribed
              ? "Turn off"
              : "Turn on alerts"}
        </button>
      </div>
      {notice && (
        <p
          className={`mt-2.5 rounded-xl border px-3 py-2 text-xs font-medium ${
            notice.tone === "error"
              ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
          }`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}
