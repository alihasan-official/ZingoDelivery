import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoCard,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { RadiusPicker } from "@/components/RadiusPicker";
import { TileMap } from "@/components/map/TileMap";
import { poolMapMarkers } from "@/components/map/markers";
import { OrderCard } from "@/components/OrderCard";
import {
  Icon,
  ProgressBar,
  ScreenScroll,
  SectionTitle,
  StatTile,
} from "@/components/ui";
import { RIDER_DEFAULTS } from "@/config";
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
    return `GPS active${accuracyText}`;
  }
  if (status === "unavailable") {
    return "Location unavailable";
  }
  return "Location not started yet";
}

export default function HomeScreen() {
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
  const nearbyPreview = [...pool]
    .sort(
      (a, b) =>
        (a.nearest_distance_km ?? Number.POSITIVE_INFINITY) -
        (b.nearest_distance_km ?? Number.POSITIVE_INFINITY),
    )
    .slice(0, 2);
  const markers = poolMapMarkers(pool, location.coords, 4);
  const gpsReady = location.coords !== null;
  const cashTone =
    mine.cash.pending_total >= cashLimit
      ? "danger"
      : mine.cash.pending_total >= cashLimit * 0.8
        ? "amber"
        : "brand";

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
          alignItems: "center",
          justifyContent: "space-between",
          gap: spacing.sm,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <ZingoText variant="eyebrow" tone="muted">
            {greetingForNow().toUpperCase()}
          </ZingoText>
          <ZingoText variant="title1">{firstName(profile?.full_name)}</ZingoText>
          <ZingoText variant="caption" tone="muted">
            {zoneName ? `Zone · ${zoneName}` : "ZingoDelivery rider"}
            {session?.user.email ? ` · ${session.user.email}` : ""}
          </ZingoText>
        </View>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: online ? colors.brand700 : colors.brand50,
            borderWidth: 2,
            borderColor: online ? colors.brand500 : colors.brand200,
            alignItems: "center",
            justifyContent: "center",
          }}
          accessibilityLabel={online ? "On duty" : "Off duty"}
        >
          <ZingoText
            variant="cardTitle"
            style={{ color: online ? colors.white : colors.brand700 }}
          >
            {firstName(profile?.full_name).slice(0, 1).toUpperCase()}
          </ZingoText>
        </View>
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
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: online ? "#22E58A" : colors.subtle,
              }}
            />
            <View style={{ gap: 1 }}>
              <ZingoText
                variant="title2"
                tone={online ? "onDark" : "content"}
              >
                {online ? "You are online" : "You are offline"}
              </ZingoText>
              <ZingoText
                variant="caption"
                tone={online ? "onDarkMuted" : "muted"}
              >
                {online
                  ? `Receiving orders within ${prefs.radiusKm} km`
                  : "Go online to receive nearby Zingo orders"}
              </ZingoText>
            </View>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: online ? "rgba(255,255,255,0.22)" : colors.line,
              backgroundColor: online
                ? "rgba(255,255,255,0.08)"
                : colors.surface2,
              paddingHorizontal: 9,
              paddingVertical: 4,
            }}
          >
            <Icon
              name={gpsReady ? "navigate" : "navigate-outline"}
              size={12}
              color={online ? "#A7F3D0" : gpsReady ? colors.brand700 : colors.muted}
            />
            <ZingoText
              variant="caption"
              style={{
                fontSize: 10,
                color: online ? "#A7F3D0" : colors.muted,
              }}
            >
              {gpsReady ? "GPS on" : "No GPS"}
            </ZingoText>
          </View>
        </View>

        <ZingoButton
          title={
            dutyBusy
              ? online
                ? "Going offline…"
                : "Going online…"
              : online
                ? "Go offline"
                : "Go online"
          }
          variant={online ? "secondary" : "primary"}
          size="lg"
          loading={dutyBusy}
          disabled={dutyBusy}
          accessibilityLabel={
            online ? "Go offline and stop new order offers" : "Go online and receive nearby orders"
          }
          onPress={() => void toggleDuty()}
        />

        <ZingoText variant="caption" tone={online ? "onDarkMuted" : "muted"}>
          {online
            ? "Duty status is saved to your rider profile. Keep the app open for offers, or enable background GPS for locked-screen tracking."
            : "Your status is saved on the server, so website orders only reach you while you are online."}
        </ZingoText>
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Today"
          subtitle={
            loading ? "Loading today's activity…" : "Your live delivery overview"
          }
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <StatTile
            label="Earnings"
            value={formatBdt(earnings.today.earnings)}
            hint={`${earnings.today.count} ${
              earnings.today.count === 1 ? "delivery" : "deliveries"
            } today`}
            icon="wallet-outline"
            tone="brand"
          />
          <StatTile
            label="Completed"
            value={String(stats.total_deliveries)}
            hint={`${stats.rating_count} ${
              stats.rating_count === 1 ? "rating" : "ratings"
            } · ${ratingText}`}
            icon="checkmark-done-outline"
          />
          <StatTile
            label="COD cash in hand"
            value={formatBdt(mine.cash.pending_total)}
            hint={`Limit ${formatBdt(cashLimit)}`}
            icon="cash-outline"
            tone={mine.cash.pending_total >= cashLimit ? "amber" : "default"}
          />
          <StatTile
            label="Nearby now"
            value={String(pool.length)}
            hint={
              openTrips.length > 0
                ? `${openTrips.length} open ${
                    openTrips.length === 1 ? "trip" : "trips"
                  }`
                : `Within ${prefs.radiusKm} km`
            }
            icon="bicycle-outline"
            tone="amber"
          />
        </View>
      </View>

      <ZingoCard style={{ gap: 10 }}>
        <SectionTitle
          title="Your area"
          subtitle={locationSummary(
            location.status,
            location.coords,
            location.accuracy_meters,
          )}
          action={
            <ZingoBadge tone={gpsReady ? "success" : "neutral"}>
              {prefs.radiusKm} km
            </ZingoBadge>
          }
        />

        <TileMap
          center={location.coords}
          markers={markers}
          radiusKm={prefs.radiusKm}
          height={230}
          emptyTitle="Waiting for your GPS"
          emptyBody="Allow location access so Zingo can show nearby orders around you."
          emptyAction={
            <ZingoButton
              title="Find my location"
              size="sm"
              loading={location.status === "requesting"}
              onPress={() => void handleUpdateLocation()}
            />
          }
          accessibilityLabel={`Map showing your position, a ${prefs.radiusKm} kilometre search area and ${pool.length} nearby orders`}
        />

        {location.error ? (
          <ZingoNotice tone="info">{location.error}</ZingoNotice>
        ) : null}

        <RadiusPicker />

        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <ZingoButton
              title={gpsReady ? "Update location" : "Find my location"}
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

        {location.coords ? (
          <ZingoText variant="caption" tone="subtle">
            Last fix{" "}
            {timeAgo(
              location.updated_at
                ? new Date(location.updated_at).toISOString()
                : null,
            )}{" "}
            · {pool.length} nearby{" "}
            {pool.length === 1 ? "order" : "orders"}
          </ZingoText>
        ) : null}
      </ZingoCard>

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Current work"
          subtitle={
            activeCount > 0
              ? `${activeCount} in progress`
              : "Nothing assigned right now"
          }
          action={
            activeCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open active deliveries"
                onPress={() => router.push("/(tabs)/active")}
                hitSlop={8}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <ZingoText variant="label" tone="brand">
                  View all
                </ZingoText>
              </Pressable>
            ) : undefined
          }
        />

        {activeCount > 0 ? (
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.brand200,
              padding: spacing.md,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: colors.brand50,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="navigate" size={20} color={colors.brand700} />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <ZingoText variant="cardTitle">
                  {activeTrip
                    ? "Delivery trip in progress"
                    : `${activeOrders.length} active ${
                        activeOrders.length === 1 ? "delivery" : "deliveries"
                      }`}
                </ZingoText>
                <ZingoText variant="caption" tone="muted">
                  {activeTrip
                    ? `${activeTrip.stops.filter((stop) => stop.status !== "completed").length} stops remaining · ${formatKm(
                        activeTrip.estimated_distance_km,
                      )} route`
                    : `Cash to collect ${formatBdt(
                        activeOrders.reduce(
                          (sum, order) => sum + order.total_payable,
                          0,
                        ),
                      )}`}
                </ZingoText>
              </View>
              <ZingoBadge tone="brand">Live</ZingoBadge>
            </View>
            <ZingoButton
              title="Continue delivery"
              variant="secondary"
              size="sm"
              onPress={() => router.push("/(tabs)/active")}
            />
          </View>
        ) : (
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.line,
              padding: spacing.md,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="checkmark-circle-outline" size={18} color={colors.brand700} />
              <ZingoText variant="body" style={{ fontWeight: "800" }}>
                All clear — no active delivery
              </ZingoText>
            </View>
            <ZingoText variant="caption" tone="muted">
              {online
                ? "New nearby orders will appear in Orders and alert you automatically."
                : "Go online to start receiving nearby website orders."}
            </ZingoText>
            <ZingoButton
              title={online ? "Browse orders" : "Go to Orders"}
              variant="secondary"
              size="sm"
              onPress={() => router.push("/(tabs)/available")}
            />
          </View>
        )}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Nearby orders"
          subtitle={
            online
              ? `${pool.length} within ${prefs.radiusKm} km · nearest first`
              : "Go online to unlock the order pool"
          }
          action={
            pool.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="See all nearby orders"
                onPress={() => router.push("/(tabs)/available")}
                hitSlop={8}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <ZingoText variant="label" tone="brand">
                  See all
                </ZingoText>
              </Pressable>
            ) : undefined
          }
        />

        {!online ? (
          <ZingoNotice tone="info">
            You are offline. Nearby orders appear after you go online.
          </ZingoNotice>
        ) : nearbyPreview.length === 0 ? (
          <ZingoNotice tone="info">
            No orders inside your radius right now. Widen the search area or
            move closer to the pickup zone.
          </ZingoNotice>
        ) : (
          nearbyPreview.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              compact
              showClaim={false}
              onOpen={() =>
                router.push({
                  pathname: "/orders/[id]",
                  params: { id: order.id },
                })
              }
            />
          ))
        )}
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
            COD cash limit
          </ZingoText>
          <ZingoText variant="label">
            {formatBdt(mine.cash.pending_total)} / {formatBdt(cashLimit)}
          </ZingoText>
        </View>
        <ProgressBar
          value={mine.cash.pending_total}
          max={cashLimit}
          tone={cashTone}
        />
        <ZingoText variant="caption" tone="muted">
          Cash you collected is held separately from earnings. Deposit it with
          the admin team from Wallet to free up your limit.
        </ZingoText>
      </ZingoCard>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <ZingoButton
            title={unreadCount > 0 ? `Alerts · ${unreadCount}` : "Alerts"}
            variant="ghost"
            onPress={() => router.push("/notifications")}
          />
        </View>
        <View style={{ flex: 1 }}>
          <ZingoButton
            title="Wallet"
            variant="ghost"
            onPress={() => router.push("/(tabs)/earnings")}
          />
        </View>
      </View>

      <ZingoText variant="caption" tone="subtle">
        {loading
          ? "Loading your latest deliveries…"
          : lastSyncedAt
            ? `Synced ${timeAgo(
                new Date(lastSyncedAt).toISOString(),
              )} · updates every 15 seconds while online`
            : "Pull down to refresh."}
      </ZingoText>
    </ScreenScroll>
  );
}
