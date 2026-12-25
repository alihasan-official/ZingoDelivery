import { useRouter } from "expo-router";
import { Pressable, Switch, View } from "react-native";

import {
  ZingoNotice,
  ZingoFlex,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import {
  HeaderIconButton,
  Icon,
  ScreenHeader,
  ScreenScroll,
  TextAction,
} from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import {
  firstName,
  formatBdt,
  formatKm,
  greetingForNow,
  initialsOf,
  timeAgo,
} from "@/lib/format";
import { activeOrderStage, tripRemainingStops } from "@/lib/riderFlow";
import { useRider } from "@/rider/RiderProvider";

export default function HomeScreen() {
  const {
    profile,
    zoneName,
    dutyBusy,
    setDuty,
    prefs,
    location,
    refreshLocation,
    pool,
    mine,
    activeTrip,
    earnings,
    stats,
    summaryReady,
    loading,
    refreshing,
    refresh,
    error,
    lastSyncedAt,
    showToast,
    unreadCount,
  } = useRider();
  const { colors } = useZingoTheme();
  const router = useRouter();

  const online = profile?.is_available === true;
  const tripOrderIds = new Set(
    (activeTrip?.orders ?? []).map((order) => order.id),
  );
  const singleActive = mine.active.filter(
    (order) => !tripOrderIds.has(order.id),
  );
  const firstActive = singleActive[0] ?? null;
  const activeCount = singleActive.length + (activeTrip ? 1 : 0);
  const activeStage = firstActive ? activeOrderStage(firstActive) : null;
  const nearest = [...pool].sort(
    (a, b) =>
      (a.nearest_distance_km ?? Number.POSITIVE_INFINITY) -
      (b.nearest_distance_km ?? Number.POSITIVE_INFINITY),
  )[0];
  const maxFee = pool.reduce(
    (best, order) => Math.max(best, order.rider_cost),
    0,
  );
  const gpsReady = location.coords !== null;

  const todayEarnings = summaryReady
    ? earnings.today.earnings
    : mine.earnings.today;
  const todayCount = summaryReady
    ? earnings.today.count
    : mine.earnings.deliveries_today;
  const weekEarnings = summaryReady
    ? earnings.last7.earnings
    : mine.earnings.week;
  const weekCount = summaryReady ? earnings.last7.count : mine.earnings.deliveries_week;

  async function toggleDuty(nextOnline: boolean) {
    if (dutyBusy) {
      return;
    }
    const result = await setDuty(nextOnline);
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

  function openActive() {
    if (activeTrip) {
      router.push("/trip");
      return;
    }
    if (firstActive) {
      router.push({
        pathname: "/orders/[id]",
        params: { id: firstActive.id },
      });
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader
        eyebrow={greetingForNow()}
        title={firstName(profile?.full_name)}
        subtitle={
          zoneName
            ? `Zone · ${zoneName}`
            : `${APP_IDENTITY.roleLabel} · ${online ? "On duty" : "Off duty"}`
        }
        right={
          <ZingoFlex direction="row" spacing={8} alignItems="center">
            <HeaderIconButton
              icon="notifications-outline"
              label="Notifications"
              badge={unreadCount}
              onPress={() => router.push("/notifications")}
            />
            <View
              accessibilityLabel={online ? "On duty" : "Off duty"}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: online ? colors.brand700 : colors.brand50,
                borderWidth: 2,
                borderColor: online ? colors.brand600 : colors.brand200,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ZingoText
                variant="label"
                style={{
                  color: online ? colors.white : colors.brand700,
                  fontSize: 13,
                  fontWeight: "900",
                }}
              >
                {initialsOf(profile?.full_name)}
              </ZingoText>
            </View>
          </ZingoFlex>
        }
      />

      <ScreenScroll
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        contentStyle={{ paddingTop: 4, paddingBottom: 20, gap: 10 }}
      >
        {/* Duty switch */}
        <ZingoFlex
          direction="column"
          spacing={8}
          style={{
            backgroundColor: online ? colors.brand900 : colors.surface,
            borderRadius: 18,
            borderWidth: online ? 0 : 1,
            borderColor: colors.line,
            paddingHorizontal: 14,
            paddingVertical: 11,
          }}
        >
          <ZingoFlex
            direction="row"
            spacing={10}
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoFlex
              direction="row"
              spacing={9}
              alignItems="center"
              style={{
                flex: 1,
                minWidth: 0,
              }}
            >
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: online ? "#22E58A" : colors.subtle,
                }}
              />
              <ZingoFlex
                direction="column"
                spacing={1}
                style={{
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <ZingoText
                  variant="title2"
                  tone={online ? "onDark" : "content"}
                  style={{ fontSize: 16 }}
                >
                  {online ? "You are online" : "You are offline"}
                </ZingoText>
                <ZingoText
                  variant="caption"
                  tone={online ? "onDarkMuted" : "muted"}
                  numberOfLines={1}
                >
                  {online
                    ? `Orders within ${prefs.radiusKm} km · ${pool.length} nearby`
                    : "Go online to receive nearby orders"}
                </ZingoText>
              </ZingoFlex>
            </ZingoFlex>
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={
                online
                  ? "Go offline and stop new order offers"
                  : "Go online and receive nearby orders"
              }
              accessibilityState={{ checked: online, disabled: dutyBusy }}
              disabled={dutyBusy}
              onPress={() => void toggleDuty(!online)}
              hitSlop={4}
              style={{
                minWidth: 52,
                minHeight: 48,
                alignItems: "center",
                justifyContent: "center",
                opacity: dutyBusy ? 0.6 : 1,
              }}
            >
              <Switch
                pointerEvents="none"
                value={online}
                trackColor={{ false: colors.line, true: colors.brand500 }}
                thumbColor={online ? colors.brandAccent : colors.white}
              />
            </Pressable>
          </ZingoFlex>

          <ZingoFlex direction="row" spacing={8} alignItems="center">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                gpsReady ? "GPS is active" : "Find my GPS location"
              }
              onPress={() => void handleUpdateLocation()}
              disabled={location.status === "requesting"}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                minHeight: 32,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: online
                  ? "rgba(255,255,255,0.22)"
                  : colors.line,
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
                color={online ? "#A7F3D0" : colors.brand700}
              />
              <ZingoText
                variant="caption"
                style={{
                  fontSize: 10.5,
                  color: online ? "#A7F3D0" : colors.brand700,
                  fontWeight: "700",
                }}
              >
                {location.status === "requesting"
                  ? "Locating…"
                  : gpsReady
                    ? "GPS active"
                    : "Find GPS"}
              </ZingoText>
            </Pressable>
            <ZingoText
              variant="caption"
              tone={online ? "onDarkMuted" : "subtle"}
              numberOfLines={1}
              style={{ flex: 1, fontSize: 10.5 }}
            >
              {dutyBusy
                ? "Saving duty status…"
                : online
                  ? "Status saved to your rider profile"
                  : "Orders only reach you while online"}
            </ZingoText>
          </ZingoFlex>
        </ZingoFlex>

        {/* Compact earnings strip */}
        <ZingoFlex
          direction="column"
          spacing={6}
          style={{
            backgroundColor: colors.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.line,
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <ZingoFlex direction="row" spacing={10} alignItems="flex-end">
            <ZingoFlex
              direction="column"
              spacing={1}
              style={{
                flex: 1.25,
                minWidth: 0,
              }}
            >
              <ZingoText
                variant="caption"
                tone="muted"
                numberOfLines={1}
                style={{ fontSize: 10.5 }}
              >
                Today
              </ZingoText>
              <ZingoText
                variant="price"
                numberOfLines={1}
                style={{ fontSize: 20, color: colors.content }}
              >
                {formatBdt(todayEarnings)}
              </ZingoText>
            </ZingoFlex>
            <ZingoFlex
              direction="column"
              spacing={1}
              style={{
                flex: 1,
                minWidth: 0,
              }}
            >
              <ZingoText
                variant="caption"
                tone="muted"
                numberOfLines={1}
                style={{ fontSize: 10.5 }}
              >
                Deliveries
              </ZingoText>
              <ZingoText
                variant="cardTitle"
                numberOfLines={1}
                style={{ fontSize: 15 }}
              >
                {summaryReady ? String(todayCount) : "—"}
              </ZingoText>
            </ZingoFlex>
            <ZingoFlex
              direction="column"
              spacing={1}
              style={{
                flex: 1,
                minWidth: 0,
              }}
            >
              <ZingoText
                variant="caption"
                tone="muted"
                numberOfLines={1}
                style={{ fontSize: 10.5 }}
              >
                Rating
              </ZingoText>
              <ZingoText
                variant="cardTitle"
                numberOfLines={1}
                style={{ fontSize: 15 }}
              >
                {summaryReady
                  ? stats.rating_avg !== null
                    ? `${stats.rating_avg.toFixed(1)} ★`
                    : "New"
                  : "—"}
              </ZingoText>
            </ZingoFlex>
          </ZingoFlex>
          <ZingoText
            variant="caption"
            tone="muted"
            numberOfLines={1}
            style={{ fontSize: 11 }}
          >
            This week {formatBdt(weekEarnings)} · {weekCount}{" "}
            {weekCount === 1 ? "delivery" : "deliveries"}
            {summaryReady
              ? ` · ${stats.rating_count} ${
                  stats.rating_count === 1 ? "rating" : "ratings"
                }`
              : ""}
          </ZingoText>
        </ZingoFlex>

        {/* Active delivery summary */}
        {activeCount > 0 && (activeTrip || firstActive) ? (
          <View
            style={{
              backgroundColor: colors.brand50,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.brand200,
              overflow: "hidden",
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                activeTrip
                  ? "Open active delivery trip"
                  : `Open active delivery ${firstActive?.order_number ?? ""}`
              }
              onPress={openActive}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                backgroundColor: pressed ? colors.surface2 : "transparent",
              })}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: colors.brand700,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="navigate" size={18} color={colors.white} />
              </View>
              <ZingoFlex
                direction="column"
                spacing={1}
                style={{
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <ZingoText
                  variant="body"
                  numberOfLines={1}
                  style={{ fontWeight: "800", fontSize: 13.5 }}
                >
                  {activeTrip
                    ? "Delivery trip in progress"
                    : activeCount > 1
                      ? `${activeCount} active deliveries`
                      : "Active delivery in progress"}
                </ZingoText>
                <ZingoText
                  variant="caption"
                  tone="muted"
                  numberOfLines={1}
                  style={{ fontSize: 11.5 }}
                >
                  {activeTrip
                    ? `${tripRemainingStops(activeTrip)} stops left · ${formatKm(
                        activeTrip.estimated_distance_km,
                      )} route`
                    : `${firstActive?.order_number ?? ""} · ${
                        activeStage?.label ?? "Accepted"
                      } · ${formatBdt(firstActive?.rider_cost ?? 0)}`}
                </ZingoText>
                {!activeTrip && activeStage ? (
                  <ZingoText
                    variant="caption"
                    tone="muted"
                    numberOfLines={1}
                    style={{ fontSize: 11, color: colors.brand800 }}
                  >
                    {activeStage.nextAction}
                  </ZingoText>
                ) : null}
              </ZingoFlex>
              <ZingoFlex
                direction="row"
                spacing={4}
                alignItems="center"
                style={{ paddingLeft: 2 }}
              >
                <ZingoText
                  variant="label"
                  style={{ color: colors.brand700, fontSize: 11.5 }}
                >
                  Continue
                </ZingoText>
                <Icon name="chevron-forward" size={15} color={colors.brand700} />
              </ZingoFlex>
            </Pressable>
          </View>
        ) : null}

        {/* Nearby preview */}
        {online && nearest ? (
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.line,
              overflow: "hidden",
            }}
          >
            <ZingoFlex
              direction="row"
              spacing={8}
              alignItems="center"
              justifyContent="space-between"
              style={{
                paddingLeft: 12,
                paddingRight: 8,
                paddingTop: 6,
              }}
            >
              <ZingoText
                variant="eyebrow"
                tone="muted"
                numberOfLines={1}
                style={{ flex: 1 }}
              >
                NEARBY ORDERS · {pool.length} WITHIN {prefs.radiusKm} KM
              </ZingoText>
              <TextAction
                label="View all"
                accessibilityLabel={`View all ${pool.length} nearby orders`}
                onPress={() => router.push("/(tabs)/orders")}
              />
            </ZingoFlex>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Nearest order ${nearest.order_number}, ${formatBdt(
                nearest.rider_cost,
              )} rider earning, ${formatKm(
                nearest.nearest_distance_km,
              )} away. Open details.`}
              onPress={() =>
                router.push({
                  pathname: "/orders/[id]",
                  params: { id: nearest.id },
                })
              }
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 9,
                minHeight: 54,
                paddingHorizontal: 12,
                paddingBottom: 10,
                paddingTop: 2,
                backgroundColor: pressed ? colors.surface2 : "transparent",
              })}
            >
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  backgroundColor: "#FEF3C7",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="storefront" size={16} color="#B45309" />
              </View>
              <ZingoFlex
                direction="column"
                spacing={1}
                style={{
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <ZingoText
                  variant="bodySmall"
                  numberOfLines={1}
                  style={{ fontWeight: "800", fontSize: 13 }}
                >
                  {nearest.order_number} ·{" "}
                  {nearest.customer_name || "Customer"}
                </ZingoText>
                <ZingoText
                  variant="caption"
                  tone="muted"
                  numberOfLines={1}
                  style={{ fontSize: 11.5 }}
                >
                  {formatKm(nearest.nearest_distance_km)} away ·{" "}
                  {nearest.delivery_address || "Drop-off shared after claim"}
                </ZingoText>
              </ZingoFlex>
              <ZingoFlex direction="column" spacing={1} alignItems="flex-end">
                <ZingoText
                  variant="label"
                  style={{ color: colors.brand700, fontWeight: "800" }}
                >
                  {formatBdt(nearest.rider_cost)}
                </ZingoText>
                <ZingoText variant="caption" tone="subtle">
                  {pool.length > 1
                    ? `up to ${formatBdt(maxFee)}`
                    : "nearest"}
                </ZingoText>
              </ZingoFlex>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              online
                ? `No nearby orders within ${prefs.radiusKm} kilometres. Open orders.`
                : "Nearby orders are locked while offline. Open orders."
            }
            onPress={() => router.push("/(tabs)/orders")}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 60,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: pressed ? colors.surface2 : colors.surface,
            })}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                backgroundColor: "#FFFBEB",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="bicycle-outline" size={19} color="#B45309" />
            </View>
            <ZingoFlex
              direction="column"
              spacing={1}
              style={{
                flex: 1,
                minWidth: 0,
              }}
            >
              <ZingoText
                variant="body"
                numberOfLines={1}
                style={{ fontWeight: "800", fontSize: 13.5 }}
              >
                {!online ? "Nearby orders locked" : "No nearby orders yet"}
              </ZingoText>
              <ZingoText
                variant="caption"
                tone="muted"
                numberOfLines={1}
                style={{ fontSize: 11.5 }}
              >
                {!online
                  ? "Go online to unlock the delivery pool"
                  : `Nothing inside ${prefs.radiusKm} km right now`}
              </ZingoText>
            </ZingoFlex>
            <ZingoFlex direction="row" spacing={2} alignItems="center">
              <ZingoText
                variant="label"
                style={{ color: colors.brand700, fontSize: 11.5 }}
              >
                Orders
              </ZingoText>
              <Icon name="chevron-forward" size={15} color={colors.brand700} />
            </ZingoFlex>
          </Pressable>
        )}

        {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

        <ZingoText
          variant="caption"
          tone="subtle"
          style={{ fontSize: 10.5, paddingHorizontal: 2 }}
        >
          {loading
            ? "Loading your latest deliveries…"
            : lastSyncedAt
              ? `Synced ${timeAgo(new Date(lastSyncedAt).toISOString())} · refreshes every 15 seconds while online`
              : "Pull down to refresh."}
        </ZingoText>
      </ScreenScroll>
    </View>
  );
}
