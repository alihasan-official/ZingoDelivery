import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { TileMap } from "@/components/map/TileMap";
import { poolMapMarkers } from "@/components/map/markers";
import { OrderCard } from "@/components/OrderCard";
import { RadiusPicker } from "@/components/RadiusPicker";
import { TripCard } from "@/components/TripCard";
import {
  EmptyState,
  Icon,
  ScreenScroll,
  SectionTitle,
  SegmentedControl,
  ToggleRow,
} from "@/components/ui";
import { formatBdt, formatKm } from "@/lib/format";
import { claimOrder, claimTrip } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type { OrderWithDistance, TripWithDistance } from "@/rider/types";

type PoolTab = "orders" | "trips";
type SortKey = "nearest" | "payout" | "pickup";

function sortOrders(orders: OrderWithDistance[], sort: SortKey): OrderWithDistance[] {
  const copy = [...orders];
  if (sort === "payout") {
    return copy.sort((a, b) => b.rider_cost - a.rider_cost);
  }
  if (sort === "pickup") {
    return copy.sort(
      (a, b) =>
        (a.pickup_distance_km ?? Number.POSITIVE_INFINITY) -
        (b.pickup_distance_km ?? Number.POSITIVE_INFINITY),
    );
  }
  return copy.sort(
    (a, b) =>
      (a.nearest_distance_km ?? Number.POSITIVE_INFINITY) -
      (b.nearest_distance_km ?? Number.POSITIVE_INFINITY),
  );
}

export default function OrdersScreen() {
  const {
    profile,
    prefs,
    updatePrefs,
    pool,
    rawPoolCount,
    openTrips,
    freshIds,
    loading,
    refreshing,
    refresh,
    error,
    location,
    refreshLocation,
    setDuty,
    dutyBusy,
    showToast,
  } = useRider();
  const { colors, spacing } = useZingoTheme();
  const router = useRouter();
  const [tab, setTab] = useState<PoolTab>("orders");
  const [sort, setSort] = useState<SortKey>("nearest");
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const online = profile?.is_available === true;
  const anyClaimInFlight = claimingKey !== null;
  const sortedPool = sortOrders(pool, sort);
  const markers = poolMapMarkers(pool, location.coords, 5);
  const waitingForLocation =
    online && !location.coords && !prefs.showAllWhenNoLocation;
  const noLocationWithAll =
    online && !location.coords && prefs.showAllWhenNoLocation;

  async function doClaimOrder(order: OrderWithDistance) {
    if (anyClaimInFlight) {
      return;
    }
    setClaimingKey(`order:${order.id}`);
    setActionError(null);
    const result = await claimOrder(order.id);
    setClaimingKey(null);
    if (!result.ok) {
      setActionError(result.message);
      showToast("error", result.message);
      void refresh(true);
      return;
    }
    showToast("success", result.message);
    void refresh(true);
    router.push({ pathname: "/orders/[id]", params: { id: order.id } });
  }

  function confirmClaimOrder(order: OrderWithDistance) {
    if (anyClaimInFlight) {
      return;
    }
    Alert.alert(
      `Claim ${order.order_number}?`,
      `You earn ${formatBdt(order.rider_cost)}. Collect ${formatBdt(
        order.total_payable,
      )} cash from the customer. The order is reserved for you once claimed.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Claim order", onPress: () => void doClaimOrder(order) },
      ],
    );
  }

  async function doClaimTrip(trip: TripWithDistance) {
    if (anyClaimInFlight) {
      return;
    }
    setClaimingKey(`trip:${trip.id}`);
    setActionError(null);
    const result = await claimTrip(trip.id);
    setClaimingKey(null);
    if (!result.ok) {
      setActionError(result.message);
      showToast("error", result.message);
      void refresh(true);
      return;
    }
    showToast("success", result.message);
    void refresh(true);
    router.push("/(tabs)/active");
  }

  function confirmClaimTrip(trip: TripWithDistance) {
    if (anyClaimInFlight) {
      return;
    }
    Alert.alert(
      `Claim this trip?`,
      `${trip.order_count} orders · ${formatKm(
        trip.estimated_distance_km,
      )} route · ${formatBdt(trip.total_payout)} payout. Collect ${formatBdt(
        trip.total_cod,
      )} cash in total.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Claim trip", onPress: () => void doClaimTrip(trip) },
      ],
    );
  }

  async function handleGoOnline() {
    const result = await setDuty(true);
    showToast(result.ok ? "success" : "error", result.message);
  }

  async function handleFindLocation() {
    const coords = await refreshLocation();
    if (coords) {
      showToast("success", "Location found. Showing nearby orders.");
    } else {
      showToast(
        "info",
        "Still waiting for a GPS fix. Move to an open area or enable location access.",
      );
    }
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
      <SectionTitle
        title="Orders"
        subtitle={
          online
            ? `${pool.length} nearby · ${openTrips.length} ${
                openTrips.length === 1 ? "trip" : "trips"
              } · within ${prefs.radiusKm} km`
            : "Go online to unlock the delivery pool"
        }
        action={
          <ZingoBadge tone={online ? "success" : "neutral"}>
            {online ? "Online" : "Offline"}
          </ZingoBadge>
        }
      />

      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}
      {actionError ? (
        <ZingoNotice tone="danger">{actionError}</ZingoNotice>
      ) : null}

      {!online ? (
        <EmptyState
          icon="moon-outline"
          title={
            profile?.is_available === false
              ? "You are offline"
              : "Duty status unavailable"
          }
          body="Available orders only appear while you are online. Go online to start receiving nearby website orders."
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
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.line,
              padding: spacing.md,
              gap: 10,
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
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon
                  name={location.coords ? "navigate" : "navigate-outline"}
                  size={15}
                  color={location.coords ? colors.brand700 : colors.muted}
                />
                <ZingoText variant="label" tone="muted">
                  {location.coords
                    ? `Searching ${prefs.radiusKm} km around you`
                    : location.status === "denied"
                      ? "Location permission off"
                      : "Waiting for GPS"}
                </ZingoText>
              </View>
              <ZingoText variant="caption" tone="subtle">
                {pool.length} in range
              </ZingoText>
            </View>

            <TileMap
              center={location.coords}
              markers={markers}
              radiusKm={prefs.radiusKm}
              height={170}
              initialZoom={13}
              emptyTitle="Location needed"
              emptyBody="Find your GPS position to see nearby orders on the map."
              emptyAction={
                <ZingoButton
                  title="Find my location"
                  size="sm"
                  loading={location.status === "requesting"}
                  onPress={() => void handleFindLocation()}
                />
              }
              accessibilityLabel={`Map of ${pool.length} nearby orders within ${prefs.radiusKm} kilometres`}
            />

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

            <RadiusPicker />

            <View style={{ flexDirection: "row", gap: 8 }}>
              {!location.coords || location.status === "denied" ? (
                <View style={{ flex: 1 }}>
                  <ZingoButton
                    title={
                      location.status === "requesting"
                        ? "Finding location…"
                        : "Find my location"
                    }
                    variant="secondary"
                    size="sm"
                    loading={location.status === "requesting"}
                    onPress={() => void handleFindLocation()}
                  />
                </View>
              ) : null}
              {!location.coords ? (
                <View style={{ flex: 1 }}>
                  <ZingoButton
                    title={
                      prefs.showAllWhenNoLocation
                        ? "Use nearby only"
                        : "Show all orders"
                    }
                    variant="ghost"
                    size="sm"
                    onPress={() =>
                      updatePrefs({
                        showAllWhenNoLocation: !prefs.showAllWhenNoLocation,
                      })
                    }
                  />
                </View>
              ) : null}
            </View>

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
          </View>

          {waitingForLocation ? (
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
          ) : (
            <>
              <SegmentedControl<PoolTab>
                options={[
                  { value: "orders", label: "Orders", count: pool.length },
                  { value: "trips", label: "Trips", count: openTrips.length },
                ]}
                value={tab}
                onChange={setTab}
              />

              {tab === "orders" ? (
                <>
                  {pool.length > 0 ? (
                    <SegmentedControl<SortKey>
                      options={[
                        { value: "nearest", label: "Nearest" },
                        { value: "payout", label: "Payout" },
                        { value: "pickup", label: "Pickup" },
                      ]}
                      value={sort}
                      onChange={setSort}
                    />
                  ) : null}

                  {pool.length === 0 ? (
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
                    <View style={{ gap: spacing.md }}>
                      {sortedPool.map((order) => (
                        <OrderCard
                          key={order.id}
                          order={order}
                          fresh={freshIds.has(order.id)}
                          claiming={claimingKey === `order:${order.id}`}
                          claimDisabled={anyClaimInFlight}
                          onOpen={() =>
                            router.push({
                              pathname: "/orders/[id]",
                              params: { id: order.id },
                            })
                          }
                          onClaim={() => confirmClaimOrder(order)}
                        />
                      ))}
                    </View>
                  )}
                </>
              ) : openTrips.length === 0 ? (
                <EmptyState
                  icon="git-network-outline"
                  title="No open trips nearby"
                  body="Multi-order delivery trips are grouped by the Zingo dispatch team. Open trips near you will show here when available."
                />
              ) : (
                <View style={{ gap: spacing.md }}>
                  {openTrips.map((trip) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      fresh={freshIds.has(trip.id)}
                      claiming={claimingKey === `trip:${trip.id}`}
                      claimDisabled={anyClaimInFlight}
                      onClaim={() => confirmClaimTrip(trip)}
                    />
                  ))}
                </View>
              )}
            </>
          )}
        </>
      )}

      {loading ? (
        <ZingoText variant="caption" tone="subtle">
          Loading available deliveries…
        </ZingoText>
      ) : null}
    </ScreenScroll>
  );
}
