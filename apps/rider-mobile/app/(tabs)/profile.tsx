import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { Alert, Linking, View } from "react-native";

import {
  ZingoBadge,
  ZingoBrandBanner,
  ZingoButton,
  ZingoCard,
  ZingoLabelValue,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { BRAND_LOGO } from "@/brand";
import { RadiusPicker } from "@/components/RadiusPicker";
import {
  Icon,
  LinkRow,
  PillButton,
  ScreenScroll,
  SectionTitle,
  ToggleRow,
} from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import {
  APP_IDENTITY,
  RIDER_SUPPORT_WHATSAPP_URL,
} from "@/config";
import { useRider } from "@/rider/RiderProvider";

export default function ProfileScreen() {
  const { session, signOut } = useAuth();
  const {
    profile,
    zoneName,
    prefs,
    updatePrefs,
    location,
    refreshLocation,
    enableBackgroundLocation,
    unreadCount,
    refreshing,
    refresh,
    showToast,
  } = useRider();
  const { colors } = useZingoTheme();
  const router = useRouter();

  const online = profile?.is_available === true;
  const version = Constants.expoConfig?.version ?? "0.2.0";

  function confirmSignOut() {
    Alert.alert(
      "Sign out of Zingo Rider?",
      "You will stop receiving nearby order alerts on this device until you sign in again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign out",
          style: "destructive",
          onPress: () => void signOut(),
        },
      ],
    );
  }

  async function handleBackgroundLocation() {
    const enabled = await enableBackgroundLocation();
    if (enabled) {
      showToast(
        "success",
        "Background location is enabled for deliveries.",
      );
    }
  }

  async function handleLocationCheck() {
    const coords = await refreshLocation();
    showToast(
      coords ? "success" : "info",
      coords
        ? "Location updated."
        : "Location not available yet. Check GPS and permissions.",
    );
  }

  function openSupport() {
    if (!RIDER_SUPPORT_WHATSAPP_URL) {
      showToast(
        "info",
        "Support WhatsApp is not configured in this build. Contact the Zingo admin team from the rider group.",
      );
      return;
    }
    void Linking.openURL(RIDER_SUPPORT_WHATSAPP_URL).catch(() => {
      showToast("error", "WhatsApp could not be opened on this device.");
    });
  }

  const locationText =
    location.status === "denied"
      ? "Permission off"
      : location.coords
        ? "GPS active"
        : location.status === "requesting"
          ? "Locating…"
          : "Not tracking";

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
      <ZingoBrandBanner
        logoSrc={BRAND_LOGO}
        title={profile?.full_name?.trim() || "Zingo rider"}
        subtitle={`${APP_IDENTITY.roleLabel} account · ${
          zoneName ? `Default zone: ${zoneName}` : "No default zone set"
        }`}
      />

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Rider profile"
          subtitle="The details saved on your Zingo rider account"
        />
        <ZingoCard style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <ZingoBadge tone={profile?.is_active ? "success" : "danger"}>
              {profile?.is_active ? "Account active" : "Inactive account"}
            </ZingoBadge>
            <ZingoBadge tone={online ? "success" : "neutral"}>
              {online ? "On duty" : "Off duty"}
            </ZingoBadge>
            <ZingoBadge tone="brand">Rider role</ZingoBadge>
          </View>

          <ZingoLabelValue
            label="Full name"
            value={profile?.full_name?.trim() || "Not set"}
          />
          <ZingoLabelValue
            label="Phone number"
            value={profile?.phone?.trim() || "Not set"}
          />
          <ZingoLabelValue
            label="Sign-in email"
            value={session?.user.email ?? "Unknown"}
          />
          <ZingoLabelValue
            label="Default zone"
            value={zoneName ?? "Not assigned"}
          />
          <ZingoLabelValue
            label="Rider ID"
            value={profile?.id ?? "—"}
          />

          <ZingoNotice tone="info">
            Name, phone, zone, duty status and account activation are managed by
            the Zingo admin team. Contact them if any rider detail needs updating.
          </ZingoNotice>
        </ZingoCard>
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Order alerts"
          subtitle="How nearby website orders reach you"
        />
        <ZingoCard style={{ gap: 6 }}>
          <ToggleRow
            label="Order alerts"
            description="Show the offer sheet, notification and vibration when a new nearby website order appears."
            value={prefs.alertsEnabled}
            onValueChange={(value) => updatePrefs({ alertsEnabled: value })}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <ToggleRow
            label="Alert sound"
            description="Play the alert sound when a new nearby order arrives."
            value={prefs.soundEnabled}
            disabled={!prefs.alertsEnabled}
            onValueChange={(value) => updatePrefs({ soundEnabled: value })}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <ToggleRow
            label="Vibration"
            description="Vibrate the phone when a new nearby order arrives."
            value={prefs.vibrationEnabled}
            disabled={!prefs.alertsEnabled}
            onValueChange={(value) => updatePrefs({ vibrationEnabled: value })}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <ToggleRow
            label="Show all orders without GPS"
            description="Fallback when location is unavailable: show every open order instead of nearby ones."
            value={prefs.showAllWhenNoLocation}
            onValueChange={(value) =>
              updatePrefs({ showAllWhenNoLocation: value })
            }
          />

          <View style={{ marginTop: 8, gap: 8 }}>
            <ZingoText variant="label" tone="muted">
              SEARCH RADIUS
            </ZingoText>
            <RadiusPicker />
            <ZingoText variant="caption" tone="muted">
              A website order is offered when its nearest pickup stop or
              drop-off point is within {prefs.radiusKm} km of your GPS position.
            </ZingoText>
          </View>
        </ZingoCard>
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Location & privacy"
          subtitle="What is tracked and when"
        />
        <ZingoCard style={{ gap: 10 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <Icon
                name="location-outline"
                size={18}
                color={colors.brand700}
              />
              <ZingoText variant="body" style={{ fontWeight: "800" }}>
                Location status
              </ZingoText>
            </View>
            <ZingoBadge
              tone={
                location.status === "denied"
                  ? "danger"
                  : location.coords
                    ? "success"
                    : "neutral"
              }
            >
              {locationText}
            </ZingoBadge>
          </View>

          <ZingoText variant="bodySmall" tone="muted">
            While you are on duty, your GPS position is used on this device to
            find Zingo website orders near you. Your live position is sent to
            Zingo dispatch only while you have an active delivery, so customers
            and admin can follow the delivery.
          </ZingoText>

          <ZingoText variant="bodySmall" tone="muted">
            Background location keeps nearby offers and active delivery tracking
            working when the screen is locked. Turn it on below; it stays active
            only while you are on duty or have active work.
          </ZingoText>

          {location.error ? (
            <ZingoNotice tone="info">{location.error}</ZingoNotice>
          ) : null}

          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <PillButton
                label="Update location"
                icon="locate-outline"
                tone="brand"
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
        </ZingoCard>
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Support & inbox" />
        <ZingoCard style={{ gap: 2, paddingVertical: 6 }}>
          <LinkRow
            icon="notifications-outline"
            title="Notifications"
            subtitle="Delivery updates, payout notices and admin messages"
            badge={unreadCount > 0 ? String(unreadCount) : undefined}
            onPress={() => router.push("/notifications")}
          />
          <LinkRow
            icon="logo-whatsapp"
            title="Contact rider support"
            subtitle={
              RIDER_SUPPORT_WHATSAPP_URL
                ? "Open WhatsApp to message the Zingo rider desk"
                : "Uses your Zingo admin or rider group"
            }
            onPress={openSupport}
          />
          <LinkRow
            icon="alert-circle-outline"
            title="Report a delivery issue"
            subtitle="Open any active delivery and use Report a delivery issue"
            onPress={() => router.push("/(tabs)/active")}
          />
          <LinkRow
            icon="help-circle-outline"
            title="How nearby orders work"
            subtitle="Website orders appear when online and within your radius"
            onPress={() => router.push("/(tabs)/available")}
          />
        </ZingoCard>
      </View>

      <ZingoCard style={{ gap: 6 }}>
        <ZingoText variant="label" tone="muted">
          APP INFO
        </ZingoText>
        <ZingoText variant="bodySmall" tone="muted">
          {APP_IDENTITY.appName} v{version} · {APP_IDENTITY.brandName}
        </ZingoText>
        <ZingoText variant="caption" tone="subtle">
          Live orders sync from the ZingoDelivery backend for Chittagong.
        </ZingoText>
      </ZingoCard>

      <ZingoButton
        title="Sign out"
        variant="danger"
        onPress={confirmSignOut}
      />
    </ScreenScroll>
  );
}
