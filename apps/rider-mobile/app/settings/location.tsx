import { useRouter } from "expo-router";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoNotice,
  ZingoFlex,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import {
  Card,
  Icon,
  PillButton,
  ScreenScroll,
} from "@/components/ui";
import { useRider } from "@/rider/RiderProvider";

export default function LocationSettingsScreen() {
  const {
    profile,
    location,
    refreshLocation,
    enableBackgroundLocation,
    showToast,
  } = useRider();
  const { colors } = useZingoTheme();
  const router = useRouter();

  const online = profile?.is_available === true;

  const locationText =
    location.status === "denied"
      ? "Permission off"
      : location.coords
        ? "GPS active"
        : location.status === "requesting"
          ? "Locating…"
          : location.status === "unavailable"
            ? "Unavailable"
            : "Not tracking";

  const locationTone =
    location.status === "denied"
      ? "danger"
      : location.coords
        ? "success"
        : "neutral";

  async function handleLocationCheck() {
    const coords = await refreshLocation();
    showToast(
      coords ? "success" : "info",
      coords
        ? "Location updated."
        : "Location not available yet. Check GPS and permissions.",
    );
  }

  async function handleBackgroundLocation() {
    const enabled = await enableBackgroundLocation();
    if (enabled) {
      showToast("success", "Background location is enabled for deliveries.");
    }
  }

  return (
    <ScreenScroll contentStyle={{ gap: 10, paddingBottom: 32 }}>
      <Card style={{ gap: 10 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <ZingoFlex direction="row" spacing={7} alignItems="center">
            <Icon name="location-outline" size={18} color={colors.brand700} />
            <ZingoText variant="body" style={{ fontWeight: "800" }}>
              Location status
            </ZingoText>
          </ZingoFlex>
          <ZingoBadge tone={locationTone}>{locationText}</ZingoBadge>
        </View>

        <ZingoText variant="bodySmall" tone="muted">
          While you are on duty, your GPS position is used on this device to
          find Zingo website orders near you. Your live position is sent to
          Zingo dispatch only while you have an active delivery, so customers
          and admin can follow the delivery.
        </ZingoText>

        <ZingoText variant="bodySmall" tone="muted">
          Background location keeps nearby offers and active delivery tracking
          working when the screen is locked. It stays active only while you are
          on duty or have active work.
        </ZingoText>

        {location.error ? (
          <ZingoNotice
            tone={location.status === "denied" ? "danger" : "info"}
          >
            {location.error}
          </ZingoNotice>
        ) : null}

        {location.coords ? (
          <ZingoText variant="caption" tone="subtle">
            Accuracy{" "}
            {location.accuracy_meters !== null &&
            Number.isFinite(location.accuracy_meters)
              ? `±${Math.round(location.accuracy_meters)} m`
              : "unknown"}
            {!online ? " · Go online to receive nearby orders." : ""}
          </ZingoText>
        ) : null}

        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PillButton
              label={
                location.status === "requesting"
                  ? "Locating…"
                  : "Update location"
              }
              icon="locate-outline"
              tone="brand"
              disabled={location.status === "requesting"}
              onPress={() => void handleLocationCheck()}
            />
          </View>
          {!location.backgroundActive ? (
            <View style={{ flex: 1 }}>
              <PillButton
                label="Enable background"
                icon="navigate-circle-outline"
                onPress={() => void handleBackgroundLocation()}
              />
            </View>
          ) : (
            <View
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                minHeight: 44,
              }}
            >
              <Icon
                name="shield-checkmark-outline"
                size={15}
                color={colors.brand700}
              />
              <ZingoText variant="caption" style={{ color: colors.brand700 }}>
                Background on
              </ZingoText>
            </View>
          )}
        </View>
      </Card>

      <Card style={{ gap: 6 }}>
        <ZingoText variant="cardTitle">Privacy</ZingoText>
        <ZingoText variant="caption" tone="muted">
          Your location is never shown to customers while you are off duty or
          have no active delivery. Distance estimates on nearby offers are
          straight-line and update as you move.
        </ZingoText>
        <PillButton
          label="Open map"
          icon="map-outline"
          tone="brand"
          onPress={() => router.push("/(tabs)/map")}
        />
      </Card>
    </ScreenScroll>
  );
}
