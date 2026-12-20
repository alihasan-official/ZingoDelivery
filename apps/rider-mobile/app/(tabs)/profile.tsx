import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { Alert, Linking, View } from "react-native";

import {
  ZingoBadge,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import {
  Card,
  Field,
  HeaderIconButton,
  Icon,
  LinkRow,
  ScreenHeader,
  ScreenScroll,
  SectionTitle,
} from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { APP_IDENTITY, RIDER_SUPPORT_WHATSAPP_URL } from "@/config";
import { initialsOf } from "@/lib/format";
import { useRider } from "@/rider/RiderProvider";

export default function ProfileScreen() {
  const { session, signOut } = useAuth();
  const {
    profile,
    zoneName,
    prefs,
    location,
    unreadCount,
    refreshing,
    refresh,
    showToast,
  } = useRider();
  const { colors } = useZingoTheme();
  const router = useRouter();

  const online = profile?.is_available === true;
  const version = Constants.expoConfig?.version ?? "0.3.0";
  const displayName = profile?.full_name?.trim() || "Zingo rider";

  function confirmSignOut() {
    Alert.alert(
      "Sign out of ZingoDelivery Rider?",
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

  const locationSummary =
    location.status === "denied"
      ? "Location permission off"
      : location.coords
        ? location.backgroundActive
          ? "GPS active · background on"
          : "GPS active"
        : location.status === "requesting"
          ? "Finding your location…"
          : "Location not tracking";

  const alertSummary = prefs.alertsEnabled
    ? `Alerts on · ${prefs.radiusKm} km radius`
    : "Alerts off";

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader
        eyebrow={APP_IDENTITY.roleLabel}
        title="Profile"
        subtitle={
          zoneName ? `Default zone · ${zoneName}` : "No default zone assigned"
        }
        right={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <HeaderIconButton
              icon="notifications-outline"
              label="Notifications"
              badge={unreadCount}
              onPress={() => router.push("/notifications")}
            />
            <HeaderIconButton
              icon="log-out-outline"
              label="Sign out"
              onPress={confirmSignOut}
            />
          </View>
        }
      />

      <ScreenScroll
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        contentStyle={{ paddingTop: 4, paddingBottom: 12, gap: 10 }}
      >
        {/* Identity card */}
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
            <View
              accessibilityLabel={`${displayName} initials`}
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: colors.brand900,
                borderWidth: 2,
                borderColor: colors.brand600,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ZingoText
                variant="cardTitle"
                style={{
                  color: colors.brandAccent,
                  fontSize: 18,
                  fontWeight: "900",
                }}
              >
                {initialsOf(profile?.full_name)}
              </ZingoText>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <ZingoText variant="title2" numberOfLines={1}>
                {displayName}
              </ZingoText>
              <ZingoText variant="caption" tone="muted" numberOfLines={1}>
                {profile?.phone?.trim() || "Phone not set"}
                {session?.user.email ? ` · ${session.user.email}` : ""}
              </ZingoText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                <ZingoBadge tone={profile?.is_active ? "success" : "danger"}>
                  {profile?.is_active ? "Account active" : "Inactive account"}
                </ZingoBadge>
                <ZingoBadge tone={online ? "success" : "neutral"}>
                  {online ? "On duty" : "Off duty"}
                </ZingoBadge>
              </View>
            </View>
          </View>

          <View
            style={{
              height: 1,
              backgroundColor: colors.line,
            }}
          />

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <View style={{ flexGrow: 1, flexBasis: "44%" }}>
              <Field
                label="Phone number"
                icon="call-outline"
                value={profile?.phone?.trim() || "Not set"}
              />
            </View>
            <View style={{ flexGrow: 1, flexBasis: "44%" }}>
              <Field
                label="Default zone"
                icon="location-outline"
                value={zoneName ?? "Not assigned"}
              />
            </View>
            <View style={{ flexGrow: 1, flexBasis: "44%" }}>
              <Field
                label="Sign-in email"
                icon="mail-outline"
                value={session?.user.email ?? "Unknown"}
              />
            </View>
            <View style={{ flexGrow: 1, flexBasis: "44%" }}>
              <Field
                label="Rider ID"
                icon="finger-print-outline"
                value={profile?.id ?? "—"}
              />
            </View>
          </View>

          <ZingoText variant="caption" tone="subtle">
            Name, phone, zone, duty status and account activation are managed by
            the Zingo admin team. Contact them if any detail needs updating.
          </ZingoText>
        </Card>

        <SectionTitle
          title="Settings"
          subtitle="Alerts, search radius and location privacy"
        />
        <Card style={{ gap: 0, paddingVertical: 4, paddingHorizontal: 6 }}>
          <LinkRow
            icon="notifications-outline"
            title="Alerts & search radius"
            subtitle={alertSummary}
            onPress={() => router.push("/settings/notifications")}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <LinkRow
            icon="location-outline"
            title="Location & privacy"
            subtitle={locationSummary}
            onPress={() => router.push("/settings/location")}
          />
        </Card>

        <SectionTitle title="Support & work" />
        <Card style={{ gap: 0, paddingVertical: 4, paddingHorizontal: 6 }}>
          <LinkRow
            icon="notifications-outline"
            title="Notifications"
            subtitle="Delivery updates, payout notices and admin messages"
            badge={unreadCount > 0 ? String(unreadCount) : undefined}
            onPress={() => router.push("/notifications")}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <LinkRow
            icon="navigate-outline"
            title="Active deliveries"
            subtitle="Continue a delivery or report a delivery issue"
            onPress={() =>
              router.push({
                pathname: "/(tabs)/orders",
                params: { tab: "active" },
              })
            }
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <LinkRow
            icon="help-circle-outline"
            title="How nearby orders work"
            subtitle="Steps from going online to completing a delivery"
            onPress={() => router.push("/settings/help")}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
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
        </Card>

        <Card style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="information-circle-outline" size={15} color={colors.muted} />
            <ZingoText variant="eyebrow" tone="muted">
              APP INFO
            </ZingoText>
          </View>
          <ZingoText variant="bodySmall" tone="muted">
            {APP_IDENTITY.appName} v{version} · {APP_IDENTITY.brandName}
          </ZingoText>
          <ZingoText variant="caption" tone="subtle">
            Live orders sync from the ZingoDelivery backend for Chittagong.
          </ZingoText>
        </Card>

        <ZingoText variant="caption" tone="subtle" style={{ textAlign: "center" }}>
          Use the sign-out button in the top-right corner to switch accounts.
        </ZingoText>
      </ScreenScroll>
    </View>
  );
}
