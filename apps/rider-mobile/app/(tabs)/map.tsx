import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoFlex,
  ZingoText,
  useIsHandset,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { RadiusPicker } from "@/components/RadiusPicker";
import { TileMap, type MapMarker } from "@/components/map/TileMap";
import {
  activeOrderMapMarkers,
  poolMapMarkers,
  tripMapMarkers,
} from "@/components/map/markers";
import {
  EmptyState,
  Icon,
  ListSkeleton,
  PillButton,
  ToggleRow,
} from "@/components/ui";
import {
  formatBdt,
  formatKm,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import { activeOrderStage, tripRemainingStops } from "@/lib/riderFlow";
import { useRider } from "@/rider/RiderProvider";
import type { OrderWithDistance } from "@/rider/types";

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

export default function MapScreen() {
  const {
    profile,
    prefs,
    updatePrefs,
    pool,
    rawPoolCount,
    mine,
    activeTrip,
    location,
    refreshLocation,
    refresh,
    setDuty,
    dutyBusy,
    loading,
    error,
    showToast,
  } = useRider();
  const { colors } = useZingoTheme();
  const isHandset = useIsHandset();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);

  const online = profile?.is_available === true;
  const tripOrderIds = new Set(
    (activeTrip?.orders ?? []).map((order) => order.id),
  );
  const singleActive = mine.active.filter(
    (order) => !tripOrderIds.has(order.id),
  );
  const activeCount = singleActive.length + (activeTrip ? 1 : 0);
  const sortedPool = useMemo(
    () =>
      [...pool].sort(
        (a, b) =>
          (a.nearest_distance_km ?? Number.POSITIVE_INFINITY) -
          (b.nearest_distance_km ?? Number.POSITIVE_INFINITY),
      ),
    [pool],
  );
  const nearest = sortedPool[0] ?? null;
  const waitingForLocation =
    online && !location.coords && !prefs.showAllWhenNoLocation;
  const noLocationWithAll =
    online && !location.coords && prefs.showAllWhenNoLocation;

  const markers = useMemo(() => {
    const map = new Map<string, MapMarker>();
    poolMapMarkers(pool, null, 6).forEach((marker) => map.set(marker.id, marker));
    mine.active.forEach((order) => {
      if (tripOrderIds.has(order.id)) {
        return;
      }
      activeOrderMapMarkers(order, null).forEach((marker) =>
        map.set(marker.id, marker),
      );
    });
    if (activeTrip) {
      tripMapMarkers(activeTrip, null).forEach((marker) =>
        map.set(marker.id, marker),
      );
    }
    if (location.coords) {
      map.set("rider", {
        id: "rider",
        lat: location.coords.lat,
        lng: location.coords.lng,
        kind: "rider",
        label: "You",
      });
    }
    return Array.from(map.values());
  }, [pool, mine.active, activeTrip, location.coords]);

  async function handleFindLocation() {
    const coords = await refreshLocation();
    if (coords) {
      showToast("success", "Location found. Showing nearby orders.");
    } else {
      showToast(
        "info",
        "Still waiting for a GPS fix. Enable location access or move to an open area.",
      );
    }
  }

  async function handleGoOnline() {
    const result = await setDuty(true);
    showToast(result.ok ? "success" : "error", result.message);
  }

  function openOrder(order: OrderWithDistance) {
    router.push({ pathname: "/orders/[id]", params: { id: order.id } });
  }

  const sheetScrollMax = Math.max(
    220,
    Math.round(height * (isHandset ? 0.5 : 0.62)),
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <TileMap
        fill
        panAllDirections
        center={location.coords}
        markers={markers}
        radiusKm={prefs.radiusKm}
        initialZoom={13}
        controlsTop={insets.top + 62}
        showAttribution={false}
        emptyTitle="Location needed for the map"
        emptyBody={
          location.status === "denied"
            ? (location.error ??
              "Location permission is off. Allow location access to see your position and nearby orders.")
            : "Turn on GPS so Zingo can show your position, search radius and nearby deliveries."
        }
        emptyAction={
          <ZingoButton
            title={
              location.status === "requesting"
                ? "Finding location…"
                : "Find my location"
            }
            loading={location.status === "requesting"}
            onPress={() => void handleFindLocation()}
          />
        }
        accessibilityLabel={`Map of nearby orders within ${prefs.radiusKm} kilometres`}
      />

      {/* Floating top status bar */}
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: insets.top + 8,
          left: 12,
          right: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <ZingoFlex
          direction="row"
          spacing={6}
          alignItems="center"
          style={{
            minHeight: 36,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: "rgba(255,255,255,0.95)",
            paddingHorizontal: 11,
          }}
        >
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: online ? colors.brand600 : colors.subtle,
            }}
          />
          <ZingoText
            variant="label"
            numberOfLines={1}
            style={{ fontSize: 12, fontWeight: "800", color: colors.content }}
          >
            {online ? "Online" : "Offline"} · {prefs.radiusKm} km
          </ZingoText>
        </ZingoFlex>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            location.coords
              ? `GPS active. ${locationSummary(
                  location.status,
                  location.coords,
                  location.accuracy_meters,
                )}`
              : "Find my GPS location"
          }
          onPress={() => void handleFindLocation()}
          disabled={location.status === "requesting"}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            minHeight: 40,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: pressed ? colors.surface2 : "rgba(255,255,255,0.95)",
            paddingHorizontal: 11,
            opacity: location.status === "requesting" ? 0.65 : 1,
          })}
        >
          <Icon
            name={location.coords ? "locate" : "locate-outline"}
            size={14}
            color={colors.brand700}
          />
          <ZingoText
            variant="label"
            style={{ fontSize: 11.5, fontWeight: "800", color: colors.brand700 }}
          >
            {location.coords
              ? "GPS on"
              : location.status === "requesting"
                ? "Locating…"
                : "Find GPS"}
          </ZingoText>
        </Pressable>
      </View>

      {/* Expandable bottom info panel */}
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: colors.surface,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderTopWidth: 1,
          borderColor: colors.line,
          shadowColor: "#0B3B24",
          shadowOpacity: 0.12,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: -3 },
          elevation: 8,
          overflow: "hidden",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            expanded ? "Collapse map details" : "Expand map details"
          }
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((value) => !value)}
          style={{
            paddingHorizontal: 14,
            paddingTop: 8,
            paddingBottom: 8,
            gap: 6,
          }}
        >
          <View
            style={{
              alignSelf: "center",
              width: 36,
              height: 4,
              borderRadius: 2,
              backgroundColor: colors.line,
            }}
          />
          <ZingoFlex
            direction="row"
            spacing={10}
            alignItems="center"
            style={{ minHeight: 40 }}
          >
            <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
              <ZingoText
                variant="body"
                numberOfLines={1}
                style={{ fontWeight: "800", fontSize: 14 }}
              >
                {online
                  ? `${pool.length} nearby ${
                      pool.length === 1 ? "order" : "orders"
                    } · ${activeCount} active`
                  : "Offline · nearby orders hidden"}
              </ZingoText>
              <ZingoText variant="caption" tone="muted" numberOfLines={1}>
                {locationSummary(
                  location.status,
                  location.coords,
                  location.accuracy_meters,
                )}
              </ZingoText>
            </ZingoFlex>
            {activeCount > 0 ? (
              <ZingoBadge tone="success">{activeCount} live</ZingoBadge>
            ) : null}
            <Icon
              name={expanded ? "chevron-down" : "chevron-up"}
              size={18}
              color={colors.muted}
            />
          </ZingoFlex>
          <ZingoText
            variant="caption"
            tone="subtle"
            style={{ fontSize: 9.5, lineHeight: 12 }}
          >
            © OpenStreetMap contributors
          </ZingoText>
        </Pressable>

        {!expanded ? (
          <ZingoFlex
            direction="column"
            spacing={8}
            style={{
              paddingHorizontal: 14,
              paddingBottom: 12,
            }}
          >
            {nearest && online ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Nearest order ${nearest.order_number}, ${formatBdt(
                  nearest.rider_cost,
                )}, ${formatKm(nearest.nearest_distance_km)} away. Open details.`}
                onPress={() => openOrder(nearest)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 9,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: pressed ? colors.surface2 : colors.surface,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  minHeight: 48,
                })}
              >
                <View
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 10,
                    backgroundColor: "#FEF3C7",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="storefront" size={15} color="#B45309" />
                </View>
                <ZingoFlex
                  direction="column"
                  spacing={0}
                  style={{
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  <ZingoText
                    variant="eyebrow"
                    tone="brand"
                    numberOfLines={1}
                  >
                    NEAREST · {nearest.order_number}
                  </ZingoText>
                  <ZingoText
                    variant="caption"
                    tone="muted"
                    numberOfLines={1}
                  >
                    {nearest.customer_name || "Customer"} ·{" "}
                    {formatKm(nearest.nearest_distance_km)} away
                  </ZingoText>
                </ZingoFlex>
                <ZingoText
                  variant="label"
                  style={{ color: colors.brand700, fontWeight: "800" }}
                >
                  {formatBdt(nearest.rider_cost)}
                </ZingoText>
              </Pressable>
            ) : (
              <ZingoFlex
                direction="row"
                spacing={8}
                alignItems="center"
                style={{ paddingBottom: 2 }}
              >
                <Icon
                  name={online ? "bicycle-outline" : "moon-outline"}
                  size={16}
                  color={colors.muted}
                />
                <ZingoText
                  variant="caption"
                  tone="muted"
                  numberOfLines={1}
                  style={{ flex: 1 }}
                >
                  {online
                    ? location.coords
                      ? `No orders inside ${prefs.radiusKm} km right now`
                      : "Find your GPS position to load nearby orders"
                    : "Go online to see nearby orders on the map"}
                </ZingoText>
              </ZingoFlex>
            )}
          </ZingoFlex>
        ) : (
          <ScrollView
            style={{ maxHeight: sheetScrollMax }}
            contentContainerStyle={{
              paddingHorizontal: 14,
              paddingBottom: 14,
              gap: 10,
            }}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

            {location.status === "denied" ? (
              <ZingoNotice tone="danger">
                {location.error ??
                  "Location permission is off. Allow location access so nearby website orders can appear."}
              </ZingoNotice>
            ) : location.error ? (
              <ZingoNotice tone="info">{location.error}</ZingoNotice>
            ) : waitingForLocation ? (
              <ZingoNotice tone="info">
                Waiting for your GPS position. Nearby orders load automatically
                once your location is found.
              </ZingoNotice>
            ) : noLocationWithAll ? (
              <ZingoNotice tone="info">
                Location is unavailable, so every open order is shown instead of
                nearby ones.
              </ZingoNotice>
            ) : null}

            {!online ? (
              <EmptyState
                icon="moon-outline"
                title="You are offline"
                body="Available orders and your live nearby map appear while you are online."
                action={
                  <ZingoButton
                    title={dutyBusy ? "Going online…" : "Go online"}
                    loading={dutyBusy}
                    disabled={dutyBusy}
                    onPress={() => void handleGoOnline()}
                  />
                }
              />
            ) : (
              <>
                <ZingoFlex direction="column" spacing={6}>
                  <ZingoText variant="label" tone="muted">
                    SEARCH RADIUS
                  </ZingoText>
                  <RadiusPicker />
                </ZingoFlex>

                {!location.coords ? (
                  <ToggleRow
                    label="Show all open orders without GPS"
                    description="Skip the proximity filter until a location fix is available."
                    value={prefs.showAllWhenNoLocation}
                    onValueChange={(value) =>
                      updatePrefs({ showAllWhenNoLocation: value })
                    }
                  />
                ) : null}

                <ZingoFlex direction="row" spacing={8}>
                  <View style={{ flex: 1 }}>
                    <PillButton
                      label={
                        location.status === "requesting"
                          ? "Finding location…"
                          : location.coords
                            ? "Update location"
                            : "Find my location"
                      }
                      icon="locate-outline"
                      tone="brand"
                      disabled={location.status === "requesting"}
                      onPress={() => void handleFindLocation()}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PillButton
                      label="Refresh map"
                      icon="refresh-outline"
                      onPress={() => void refresh()}
                    />
                  </View>
                </ZingoFlex>

                {activeCount > 0 ? (
                  <ZingoFlex direction="column" spacing={6}>
                    <ZingoText variant="label" tone="muted">
                      ACTIVE WORK
                    </ZingoText>
                    {activeTrip ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Open active delivery trip"
                        onPress={() => router.push("/trip")}
                        style={({ pressed }) => ({
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 9,
                          minHeight: 48,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: colors.brand200,
                          backgroundColor: pressed
                            ? colors.surface2
                            : colors.brand50,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                        })}
                      >
                        <Icon
                          name="git-network-outline"
                          size={17}
                          color={colors.brand700}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <ZingoText
                            variant="bodySmall"
                            style={{ fontWeight: "800" }}
                          >
                            Active trip · {tripRemainingStops(activeTrip)} stops
                            left
                          </ZingoText>
                          <ZingoText
                            variant="caption"
                            tone="muted"
                            numberOfLines={1}
                          >
                            {formatBdt(activeTrip.total_payout)} payout ·{" "}
                            {formatBdt(activeTrip.total_cod_remaining)} COD left
                          </ZingoText>
                        </View>
                        <Icon
                          name="chevron-forward"
                          size={16}
                          color={colors.brand700}
                        />
                      </Pressable>
                    ) : null}
                    {singleActive.map((order) => (
                      <Pressable
                        key={order.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Open active order ${order.order_number}`}
                        onPress={() =>
                          router.push({
                            pathname: "/orders/[id]",
                            params: { id: order.id },
                          })
                        }
                        style={({ pressed }) => ({
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 9,
                          minHeight: 48,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: colors.brand200,
                          backgroundColor: pressed
                            ? colors.surface2
                            : colors.brand50,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                        })}
                      >
                        <Icon
                          name="navigate-outline"
                          size={17}
                          color={colors.brand700}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <ZingoText
                            variant="bodySmall"
                            style={{ fontWeight: "800" }}
                          >
                            {order.order_number} ·{" "}
                            {activeOrderStage(order).label}
                          </ZingoText>
                          <ZingoText
                            variant="caption"
                            tone="muted"
                            numberOfLines={1}
                          >
                            {order.customer_name || "Customer"} ·{" "}
                            {formatBdt(order.rider_cost)}
                          </ZingoText>
                        </View>
                        <Icon
                          name="chevron-forward"
                          size={16}
                          color={colors.brand700}
                        />
                      </Pressable>
                    ))}
                  </ZingoFlex>
                ) : null}

                <ZingoFlex direction="column" spacing={6}>
                  <ZingoText variant="label" tone="muted">
                    NEARBY ORDERS
                  </ZingoText>
                  {loading && pool.length === 0 ? (
                    <ListSkeleton count={2} />
                  ) : waitingForLocation ? (
                    <EmptyState
                      icon="locate-outline"
                      title="Location needed for nearby orders"
                      body="Zingo Rider shows orders placed near your current position. Find your GPS location to load the live pool."
                      action={
                        <ZingoButton
                          title="Use my current location"
                          loading={location.status === "requesting"}
                          onPress={() => void handleFindLocation()}
                        />
                      }
                    />
                  ) : pool.length === 0 ? (
                    <EmptyState
                      icon="bicycle-outline"
                      title={
                        rawPoolCount > 0
                          ? "No orders inside your radius"
                          : "No nearby orders right now"
                      }
                      body={
                        rawPoolCount > 0
                          ? `${rawPoolCount} open ${
                              rawPoolCount === 1 ? "order is" : "orders are"
                            } outside ${prefs.radiusKm} km. Widen your search radius or move closer to the pickup area.`
                          : "New Zingo website orders placed near you will appear here automatically and alert you while you are online."
                      }
                      action={
                        rawPoolCount > 0 && prefs.radiusKm < 12 ? (
                          <ZingoButton
                            title="Widen search radius"
                            variant="secondary"
                            onPress={() =>
                              updatePrefs({
                                radiusKm:
                                  prefs.radiusKm < 5
                                    ? 5
                                    : prefs.radiusKm < 8
                                      ? 8
                                      : 12,
                              })
                            }
                          />
                        ) : undefined
                      }
                    />
                  ) : (
                    sortedPool.slice(0, 6).map((order) => (
                      <MapOrderRow
                        key={order.id}
                        order={order}
                        onPress={() => openOrder(order)}
                      />
                    ))
                  )}
                </ZingoFlex>

                <PillButton
                  label={`View all orders (${pool.length})`}
                  icon="receipt-outline"
                  tone="brand"
                  onPress={() => router.push("/(tabs)/orders")}
                />
              </>
            )}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

function MapOrderRow({
  order,
  onPress,
}: {
  order: OrderWithDistance;
  onPress: () => void;
}) {
  const { colors } = useZingoTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Order ${order.order_number}, ${formatBdt(
        order.rider_cost,
      )} rider earning, ${formatKm(order.nearest_distance_km)} away. Open details.`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        minHeight: 54,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: pressed ? colors.surface2 : colors.surface,
        paddingHorizontal: 10,
        paddingVertical: 8,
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
        <Icon name="storefront" size={15} color="#B45309" />
      </View>
      <ZingoFlex direction="column" spacing={1} style={{ flex: 1, minWidth: 0 }}>
        <ZingoFlex direction="row" spacing={6} alignItems="center">
          <ZingoText variant="eyebrow" tone="brand" numberOfLines={1}>
            {order.order_number}
          </ZingoText>
          <ZingoBadge tone={orderStatusTone(order.status)}>
            {orderStatusLabel(order.status)}
          </ZingoBadge>
        </ZingoFlex>
        <ZingoText variant="caption" tone="muted" numberOfLines={1}>
          {order.customer_name || "Customer"} ·{" "}
          {order.delivery_address || "Drop-off pin shared after claim"}
        </ZingoText>
      </ZingoFlex>
      <ZingoFlex direction="column" spacing={1} alignItems="flex-end">
        <ZingoText variant="label" style={{ color: colors.brand700 }}>
          {formatBdt(order.rider_cost)}
        </ZingoText>
        <ZingoText variant="caption" tone="subtle" numberOfLines={1}>
          {formatKm(order.nearest_distance_km)}
        </ZingoText>
      </ZingoFlex>
    </Pressable>
  );
}
