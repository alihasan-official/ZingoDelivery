import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import {
  ZingoButton,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { OrderCard } from "@/components/OrderCard";
import { RadiusPicker } from "@/components/RadiusPicker";
import { TripCard } from "@/components/TripCard";
import {
  EmptyState,
  ScreenScroll,
  SectionTitle,
  SegmentedControl,
  ToggleRow,
} from "@/components/ui";
import { claimOrder, claimTrip } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type { OrderWithDistance, TripWithDistance } from "@/rider/types";

type PoolTab = "orders" | "trips";

export default function AvailableScreen() {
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
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const online = profile?.is_available === true;

  async function handleClaimOrder(order: OrderWithDistance) {
    if (claimingKey) {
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

  async function handleClaimTrip(trip: TripWithDistance) {
    if (claimingKey) {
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

  const waitingForLocation =
    online && !location.coords && !prefs.showAllWhenNoLocation;
  const noLocationWithAll = online && !location.coords && prefs.showAllWhenNoLocation;

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
      <SectionTitle
        title="Available work"
        subtitle={
          online
            ? `Live orders from the Zingo website within ${prefs.radiusKm} km`
            : "Go on duty to unlock the delivery pool"
        }
      />

      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}
      {actionError ? (
        <ZingoNotice tone="danger">{actionError}</ZingoNotice>
      ) : null}

      {!online ? (
        <EmptyState
          icon="moon-outline"
          title={profile?.is_available === false ? "You are off duty" : "Duty status unavailable"}
          body="Available orders only appear while you are on duty. Toggle online to start receiving nearby website orders."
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
              borderRadius: 16,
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
              <ZingoText variant="label" tone="muted">
                SEARCH RADIUS
              </ZingoText>
              <ZingoText variant="label" tone="brand">
                {prefs.radiusKm} km around you
              </ZingoText>
            </View>
            <RadiusPicker />

            {location.status === "denied" ? (
              <ZingoNotice tone="danger">
                {location.error ??
                  "Location permission is off. Allow location access so nearby website orders can appear."}
              </ZingoNotice>
            ) : location.error ? (
              <ZingoNotice tone="info">{location.error}</ZingoNotice>
            ) : waitingForLocation ? (
              <ZingoNotice tone="info">
                Waiting for your GPS position. Nearby orders will load automatically
                once your location is found.
              </ZingoNotice>
            ) : noLocationWithAll ? (
              <ZingoNotice tone="info">
                Location is unavailable, so you are seeing every open order
                instead of nearby ones. Widen or find your GPS location for
                accurate distances.
              </ZingoNotice>
            ) : null}

            {location.status === "denied" || !location.coords ? (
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
            ) : null}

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
                pool.length === 0 ? (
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
                        : "New Zingo website orders placed near you will appear here automatically and alert you while you are on duty."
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
                    {pool.map((order) => (
                      <OrderCard
                        key={order.id}
                        order={order}
                        fresh={freshIds.has(order.id)}
                        claiming={claimingKey === `order:${order.id}`}
                        onOpen={() =>
                          router.push({
                            pathname: "/orders/[id]",
                            params: { id: order.id },
                          })
                        }
                        onClaim={() => void handleClaimOrder(order)}
                      />
                    ))}
                  </View>
                )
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
                      onClaim={() => void handleClaimTrip(trip)}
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
