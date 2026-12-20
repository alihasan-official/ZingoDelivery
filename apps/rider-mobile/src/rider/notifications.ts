import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const ALERT_CHANNEL = "nearby-orders-alert";
const SOUND_ONLY_CHANNEL = "nearby-orders-sound";
const QUIET_CHANNEL = "nearby-orders-quiet";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Creates Android notification channels used for nearby order offers. */
export async function configureNotifications(): Promise<void> {
  if (Platform.OS !== "android") {
    return;
  }
  try {
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
      name: "Nearby delivery offers",
      description:
        "Alerts when a Zingo website order is placed within your search radius.",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: "#FBBF24",
      sound: "default",
      enableVibrate: true,
    });
    await Notifications.setNotificationChannelAsync(SOUND_ONLY_CHANNEL, {
      name: "Nearby delivery offers (no vibration)",
      description:
        "Nearby order alerts with sound on and vibration turned off in the app settings.",
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: "#FBBF24",
      sound: "default",
      enableVibrate: false,
    });
    await Notifications.setNotificationChannelAsync(QUIET_CHANNEL, {
      name: "Nearby delivery offers (silent)",
      description:
        "Nearby order alerts with sound turned off in the app settings.",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      enableVibrate: false,
    });
  } catch {
    // Notification channels are supported on Android 8+; older builds skip.
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) {
      return true;
    }
    if (!current.canAskAgain) {
      return false;
    }
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

export async function notifyNewNearbyOffers(
  offer: {
    count: number;
    firstOrderNumber: string | null;
    nearestKm: number | null;
    payout: number;
  },
  soundEnabled: boolean,
  vibrationEnabled: boolean,
): Promise<void> {
  try {
    const channelId = !soundEnabled
      ? QUIET_CHANNEL
      : vibrationEnabled
        ? ALERT_CHANNEL
        : SOUND_ONLY_CHANNEL;
    const distanceText =
      offer.nearestKm !== null && Number.isFinite(offer.nearestKm)
        ? offer.nearestKm < 1
          ? `${Math.round(offer.nearestKm * 1000)} m away`
          : `${offer.nearestKm.toFixed(1)} km away`
        : "near you";
    const body =
      offer.count > 1
        ? `${offer.count} new deliveries are waiting ${distanceText}. Open ZingoDelivery Rider to claim.`
        : offer.firstOrderNumber
          ? `Order ${offer.firstOrderNumber} is ${distanceText}${
              offer.payout > 0 ? ` · earn \u09F3${Math.round(offer.payout)}` : ""
            }. Tap to claim.`
          : `A new delivery is ${distanceText}. Open ZingoDelivery Rider to claim.`;

    await Notifications.scheduleNotificationAsync({
      content: {
        title:
          offer.count > 1
            ? `${offer.count} new nearby deliveries`
            : "New nearby delivery",
        body,
        data: { type: "nearby_offer" },
        ...(soundEnabled ? { sound: "default" } : {}),
        ...(Platform.OS === "android"
          ? { priority: Notifications.AndroidNotificationPriority.HIGH }
          : {}),
      },
      trigger: Platform.OS === "android" ? { channelId } : null,
    });
  } catch {
    // Notifications are best-effort; the in-app offer sheet still appears.
  }
}
