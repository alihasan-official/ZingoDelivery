import { useRouter } from "expo-router";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoCard,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { RadiusPicker } from "@/components/RadiusPicker";
import {
  Icon,
  ProgressBar,
  ScreenScroll,
  SectionTitle,
  StatTile,
} from "@/components/ui";
import { RIDER_DEFAULTS } from "@/config";
import { useAuth } from "@/auth/AuthProvider";
import {
  firstName,
  formatBdt,
  formatKm,
  greetingForNow,
  timeAgo,
} from "@/lib/format";
import { useRider } from "@/rider/RiderProvider";

function locationSummary(
  status: string,
  coords: { lat: number; lng: number } | null,
  accuracy: number | null,
): string {
  if (status === "denied") {
    return "Location permission is off";
  }
  if (status === "requesting") {
    return "Finding your GPS position…";
  }
  if (coords) {
    const accuracyText =
      accuracy !== null && Number.isFinite(accuracy)
        ? ` · ±${Math.round(accuracy)} m`
        : "";
    return `GPS active (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})${accuracyText}`;
  }
  if (status === "unavailable") {
    return "Location unavailable";
  }
  return "Location not started yet";
}

export default function DutyScreen() {
  const { session } = useAuth();
  const {
    profile,
    zoneName,
    dutyBusy,
    setDuty,
    prefs,
    location,
    refreshLocation,
    enableBackgroundLocation,
    pool,
    openTrips,
    mine,
    activeTrip,
    earnings,
    stats,
    loading,
    refreshing,
    refresh,
    error,
    lastSyncedAt,
    showToast,
    unreadCount,
  } = useRider();
  const { colors, spacing } = useZingoTheme();
  const router = useRouter();

  const online = profile?.is_available === true;
  const activeOrders = mine.active;
  const activeCount = activeOrders.length + (activeTrip ? 1 : 0);
  const cashLimit =
    mine.cash.limit > 0 ? mine.cash.limit : RIDER_DEFAULTS.cashLimitFallback;
  const ratingText =
    stats.rating_avg !== null ? `${stats.rating_avg.toFixed(1)} ★` : "New";
  const ratingHint =
    stats.rating_count > 0
      ? `${stats.rating_count} ${stats.rating_count === 1 ? "rating" : "ratings"}`
      : "No ratings yet";

  async function toggleDuty() {
    const result = await setDuty(!online);
    showToast(result.ok ? "success" : "error", result.message);
  }

  async function handleUpdateLocation() {
    const coords = await refreshLocation();
    if (!coords) {
      showToast(
        "info",
        "Location not updated yet. Turn on GPS and allow location access, then try again.",
      );
    } else {
      showToast("success", "Location updated for nearby orders.");
    }
  }

  async function handleBackgroundLocation() {
    const enabled = await enableBackgroundLocation();
    if (enabled) {
      showToast(
        "success",
        "Background location is on. Your delivery position updates with the screen locked.",
      );
    }
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: spacing.sm,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <ZingoText variant="eyebrow" tone="muted">
            {greetingForNow().toUpperCase()}
          </ZingoText>
          <ZingoText variant="title1">
            {firstName(profile?.full_name)}
          </ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            {zoneName ? `Default zone · ${zoneName}` : "ZingoDelivery rider"}
            {session?.user.email ? ` · ${session.user.email}` : ""}
          </ZingoText>
        </View>
        <ZingoBadge tone={online ? "success" : "neutral"}>
          {online ? "On duty" : "Off duty"}
        </ZingoBadge>
      </View>

      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

      <View
        style={{
          backgroundColor: online ? colors.brand900 : colors.surface,
          borderRadius: 22,
          borderWidth: online ? 0 : 1,
          borderColor: colors.line,
          padding: spacing.lg,
          gap: 12,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: online
                  ? "rgba(34,229,138,0.16)"
                  : colors.brand50,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon
                name="power"
                size={22}
                color={online ? "#22E58A" : colors.brand700}
              />
            </View>
            <View style={{ gap: 1 }}>
              <ZingoText
                variant="title2"
                tone={online ? "onDark" : "content"}
              >
                {online ? "You are on duty" : "You are off duty"}
              </ZingoText>
              <ZingoText
                variant="caption"
                tone={online ? "onDarkMuted" : "muted"}
              >
                {online
                  ? `Nearby website orders within ${prefs.radiusKm} km alert you automatically.`
                  : "Go online to see and claim nearby Zingo orders."}
              </ZingoText>
            </View>
          </View>
        </View>

        <ZingoButton
          title={
            dutyBusy
              ? online
                ? "Going off duty…"
                : "Going online…"
              : online
                ? "Go off duty"
                : "Go online"
          }
          variant={online ? "secondary" : "primary"}
          size="lg"
          loading={dutyBusy}
          disabled={dutyBusy}
          onPress={() => void toggleDuty()}
        />

        {online ? (
          <ZingoText variant="caption" tone="onDarkMuted">
            Duty status is saved to your Zingo rider profile, so website orders
            start appearing as soon as you are online and inside your radius.
          </ZingoText>
        ) : null}
      </View>

      <ZingoCard style={{ gap: 12 }}>
        <SectionTitle
          title="Location & search area"
          subtitle={locationSummary(
            location.status,
            location.coords,
            location.accuracy_meters,
          )}
        />

        {location.error ? (
          <ZingoNotice tone="info">{location.error}</ZingoNotice>
        ) : null}

        <RadiusPicker />

        <ZingoText variant="caption" tone="muted">
          {location.coords
            ? `Searching ${prefs.radiusKm} km around your live GPS position.`
            : `Orders within ${prefs.radiusKm} km of your position appear when GPS is available.`}
        </ZingoText>

        {location.coords ? (
          <ZingoText variant="caption" tone="subtle">
            Last GPS fix {timeAgo(
              location.updated_at ? new Date(location.updated_at).toISOString() : null,
            )}
          </ZingoText>
        ) : null}

        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <ZingoButton
              title={location.coords ? "Update location" : "Find my location"}
              variant="secondary"
              size="sm"
              loading={location.status === "requesting"}
              onPress={() => void handleUpdateLocation()}
            />
          </View>
          {!location.backgroundActive ? (
            <View style={{ flex: 1 }}>
              <ZingoButton
                title="Background GPS"
                variant="ghost"
                size="sm"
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
              <Icon name="shield-checkmark-outline" size={15} color={colors.brand700} />
              <ZingoText variant="caption" style={{ color: colors.brand700 }}>
                Background GPS on
              </ZingoText>
            </View>
          )}
        </View>
      </ZingoCard>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <StatTile
          label="Today's earnings"
          value={formatBdt(earnings.today.earnings)}
          hint={`${earnings.today.count} ${
            earnings.today.count === 1 ? "delivery" : "deliveries"
          } today`}
          icon="wallet-outline"
          tone="brand"
        />
        <StatTile
          label="Rating"
          value={ratingText}
          hint={ratingHint}
          icon="star-outline"
          tone="amber"
        />
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <StatTile
          label="Deliveries total"
          value={String(stats.total_deliveries)}
          hint="Completed with Zingo"
          icon="checkmark-done-outline"
        />
        <StatTile
          label="COD to deposit"
          value={formatBdt(mine.cash.pending_total)}
          hint={`Limit ${formatBdt(cashLimit)}`}
          icon="cash-outline"
          tone={mine.cash.pending_total >= cashLimit ? "amber" : "default"}
        />
      </View>

      <ZingoCard style={{ gap: 8 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <ZingoText variant="label" tone="muted">
            Cash limit usage
          </ZingoText>
          <ZingoText variant="label">
            {formatBdt(mine.cash.pending_total)} / {formatBdt(cashLimit)}
          </ZingoText>
        </View>
        <ProgressBar
          value={mine.cash.pending_total}
          max={cashLimit}
          tone={mine.cash.pending_total >= cashLimit ? "danger" : "brand"}
        />
        <ZingoText variant="caption" tone="muted">
          Hand cash to the admin team and record a deposit request in Earnings to
          free up your COD limit.
        </ZingoText>
      </ZingoCard>

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Your work now"
          subtitle={`${activeCount} active · ${pool.length} nearby ${
            openTrips.length > 0
              ? `+ ${openTrips.length} ${openTrips.length === 1 ? "trip" : "trips"}`
              : ""
          }`}
        />

        {activeCount > 0 ? (
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.brand200,
              padding: spacing.md,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="navigate" size={18} color={colors.brand700} />
              <ZingoText variant="cardTitle" style={{ flex: 1 }}>
                {activeTrip
                  ? "Delivery trip in progress"
                  : `${activeOrders.length} active ${
                      activeOrders.length === 1 ? "delivery" : "deliveries"
                    }`}
              </ZingoText>
            </View>
            <ZingoButton
              title="Open active deliveries"
              variant="secondary"
              size="sm"
              onPress={() => router.push("/(tabs)/active")}
            />
          </View>
        ) : null}

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <ZingoButton
              title={
                pool.length > 0
                  ? `${pool.length} nearby ${
                      pool.length === 1 ? "order" : "orders"
                    }`
                  : "View available"
              }
              variant="secondary"
              onPress={() => router.push("/(tabs)/available")}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ZingoButton
              title={unreadCount > 0 ? `${unreadCount} new alerts` : "Notifications"}
              variant="ghost"
              onPress={() => router.push("/notifications")}
            />
          </View>
        </View>

        {activeTrip ? (
          <ZingoText variant="caption" tone="muted">
            Trip route estimate {formatKm(activeTrip.estimated_distance_km)} ·{" "}
            {formatBdt(activeTrip.total_payout)} payout
          </ZingoText>
        ) : null}
      </View>

      <ZingoText variant="caption" tone="subtle">
        {loading
          ? "Loading your latest deliveries…"
          : lastSyncedAt
            ? `Synced ${timeAgo(new Date(lastSyncedAt).toISOString())} · updates automatically every 15 seconds while on duty`
            : "Pull down to refresh."}
      </ZingoText>
    </ScreenScroll>
  );
}
