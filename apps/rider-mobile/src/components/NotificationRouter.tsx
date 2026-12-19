import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";

import { useRider } from "@/rider/RiderProvider";

/**
 * Opens the Orders tab when the rider taps a nearby-offer notification.
 * The response is deduplicated so a cold start does not navigate twice.
 */
export function NotificationRouter() {
  const router = useRouter();
  const { refresh, access } = useRider();
  const lastHandledRef = useRef<string | null>(null);
  const lastResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!lastResponse) {
      return;
    }
    const identifier = lastResponse.notification.request.identifier;
    if (lastHandledRef.current === identifier) {
      return;
    }
    const data: unknown = lastResponse.notification.request.content.data;
    const type =
      typeof data === "object" && data !== null && "type" in data
        ? (data as { type?: unknown }).type
        : null;
    if (access !== "ready") {
      // Cold start: keep the response pending until the rider profile is
      // ready, then this effect runs again because access changed.
      return;
    }
    lastHandledRef.current = identifier;
    if (type === "nearby_offer" || type === undefined) {
      void refresh(true);
      router.push("/(tabs)/available");
    }
  }, [access, lastResponse, refresh, router]);

  return null;
}
