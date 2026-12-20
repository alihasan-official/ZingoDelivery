import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { ActiveOrderCard } from "@/components/ActiveOrderCard";
import { OrderCard } from "@/components/OrderCard";
import { TripCard } from "@/components/TripCard";
import {
  ChipTabs,
  EmptyState,
  Icon,
  ListSkeleton,
  ProgressBar,
  ScreenHeader,
  ScreenScroll,
  SegmentedControl,
  TextAction,
} from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { formatBdt, formatDateTime, orderStatusLabel, orderStatusTone } from "@/lib/format";
import { claimOrder, claimTrip, loadRiderOrderHistory } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type {
  OrderStatus,
  OrderWithDistance,
  RiderHistoryRow,
  RiderTrip,
  TripWithDistance,
} from "@/rider/types";

type OrdersTab = "available" | "accepted" | "active" | "completed" | "cancelled";
type PoolTab = "orders" | "trips";
type SortKey = "nearest" | "payout" | "pickup";

function parseTab(value: string | undefined): OrdersTab {
  if (
    value === "accepted" ||
    value === "active" ||
    value === "completed" ||
    value === "cancelled"
  ) {
    return value;
  }
  return "available";
}

function sortOrders(
  orders: OrderWithDistance[],
  sort: SortKey,
): OrderWithDistance[] {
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
    pool,
    rawPoolCount,
    openTrips,
    activeTrip,
    mine,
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
  const { session } = useAuth();
  const { colors } = useZingoTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const tabParam = typeof params.tab === "string" ? params.tab : undefined;
  const riderId = session?.user.id ?? null;

  const [tab, setTab] = useState<OrdersTab>(() => parseTab(tabParam));
  const [poolTab, setPoolTab] = useState<PoolTab>("orders");
  const [sort, setSort] = useState<SortKey>("nearest");
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [history, setHistory] = useState<RiderHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    if (tabParam) {
      setTab(parseTab(tabParam));
    }
  }, [tabParam]);

  const loadHistory = useCallback(async () => {
    if (!riderId) {
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    const result = await loadRiderOrderHistory(riderId, 100);
    setHistoryLoading(false);
    if (result.error) {
      setHistoryError(result.error);
      return;
    }
    setHistoryError(null);
    setHistory(result.data);
  }, [riderId]);

  useFocusEffect(
    useCallback(() => {
      void loadHistory();
    }, [loadHistory]),
  );

  const online = profile?.is_available === true;
  const anyClaimInFlight = claimingKey !== null;
  const tripOrderIds = new Set(
    (activeTrip?.orders ?? []).map((order) => order.id),
  );
  const singleActive = mine.active.filter(
    (order) => !tripOrderIds.has(order.id),
  );
  const acceptedOrders = singleActive.filter(
    (order) =>
      order.status === "pending" ||
      order.status === "confirmed" ||
      order.status === "preparing",
  );
  const activeOrders = singleActive.filter(
    (order) =>
      order.status === "ready_for_pickup" ||
      order.status === "out_for_delivery",
  );
  const delivered = history.filter((row) => row.status === "delivered");
  const cancelled = history.filter((row) => row.status === "cancelled");
  const sortedPool = sortOrders(pool, sort);
  const waitingForLocation =
    online && !location.coords && !prefs.showAllWhenNoLocation;
  const noLocationWithAll =
    online && !location.coords && prefs.showAllWhenNoLocation;
  const activeWorkCount = activeOrders.length + (activeTrip ? 1 : 0);

  const tabOptions: ReadonlyArray<{
    value: OrdersTab;
    label: string;
    count?: number;
  }> = [
    {
      value: "available",
      label: "Available",
      count: pool.length + openTrips.length,
    },
    { value: "accepted", label: "Accepted", count: acceptedOrders.length },
    { value: "active", label: "Active", count: activeWorkCount },
    { value: "completed", label: "Completed", count: delivered.length },
    { value: "cancelled", label: "Cancelled", count: cancelled.length },
  ];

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
    router.push("/trip");
  }

  function confirmClaimTrip(trip: TripWithDistance) {
    if (anyClaimInFlight) {
      return;
    }
    Alert.alert(
      "Claim this trip?",
      `${trip.order_count} orders · ${trip.estimated_distance_km.toFixed(
        1,
      )} km route · ${formatBdt(trip.total_payout)} payout. Collect ${formatBdt(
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

  async function handleRefresh() {
    await Promise.all([refresh(), loadHistory()]);
  }

  function openOrder(orderId: string) {
    router.push({ pathname: "/orders/[id]", params: { id: orderId } });
  }

  function renderAvailable() {
    if (!online) {
      return (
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
      );
    }

    if (waitingForLocation) {
      return (
        <EmptyState
          icon="locate-outline"
          title="Location needed for nearby orders"
          body="ZingoDelivery Rider shows orders placed near your current position. Find your GPS location to load the live pool."
          action={
            <ZingoButton
              title="Use my current location"
              loading={location.status === "requesting"}
              onPress={() => void handleFindLocation()}
            />
          }
        />
      );
    }

    return (
      <>
        {location.status === "denied" ? (
          <ZingoNotice tone="danger">
            {location.error ??
              "Location permission is off. Allow location access so nearby website orders can appear."}
          </ZingoNotice>
        ) : location.error ? (
          <ZingoNotice tone="info">{location.error}</ZingoNotice>
        ) : noLocationWithAll ? (
          <ZingoNotice tone="info">
            Location is unavailable, so every open order is shown instead of
            nearby ones.
          </ZingoNotice>
        ) : null}

        <SegmentedControl<PoolTab>
          options={[
            { value: "orders", label: "Orders", count: pool.length },
            { value: "trips", label: "Trips", count: openTrips.length },
          ]}
          value={poolTab}
          onChange={setPoolTab}
        />

        {poolTab === "orders" ? (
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

            {loading && pool.length === 0 ? (
              <ListSkeleton count={2} />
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
                  <View style={{ gap: 8 }}>
                    {rawPoolCount > 0 && prefs.radiusKm < 12 ? (
                      <ZingoButton
                        title="Widen search radius"
                        variant="secondary"
                        onPress={() => router.push("/(tabs)/map")}
                      />
                    ) : null}
                    <ZingoButton
                      title="Refresh orders"
                      variant="ghost"
                      onPress={() => void handleRefresh()}
                    />
                  </View>
                }
              />
            ) : (
              <View style={{ gap: 10 }}>
                {sortedPool.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    compact
                    fresh={freshIds.has(order.id)}
                    claiming={claimingKey === `order:${order.id}`}
                    claimDisabled={anyClaimInFlight}
                    onOpen={() => openOrder(order.id)}
                    onClaim={() => confirmClaimOrder(order)}
                  />
                ))}
              </View>
            )}
          </>
        ) : loading && openTrips.length === 0 ? (
          <ListSkeleton count={2} />
        ) : openTrips.length === 0 ? (
          <EmptyState
            icon="git-network-outline"
            title="No open trips nearby"
            body="Multi-order delivery trips are grouped by the Zingo dispatch team. Open trips near you will show here when available."
          />
        ) : (
          <View style={{ gap: 10 }}>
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
    );
  }

  function renderAccepted() {
    if (loading && mine.active.length === 0) {
      return <ListSkeleton count={2} />;
    }
    if (acceptedOrders.length === 0) {
      return (
        <EmptyState
          icon="briefcase-outline"
          title="No accepted orders"
          body="Orders you claim while the store is still preparing appear here. They move to Active once pickup is ready or after you start collecting."
          action={
            <ZingoButton
              title="Browse available orders"
              variant="secondary"
              onPress={() => setTab("available")}
            />
          }
        />
      );
    }
    return (
      <View style={{ gap: 10 }}>
        {acceptedOrders.map((order) => (
          <ActiveOrderCard
            key={order.id}
            order={order}
            onOpen={() => openOrder(order.id)}
          />
        ))}
      </View>
    );
  }

  function renderActive() {
    if (loading && mine.active.length === 0 && !activeTrip) {
      return <ListSkeleton count={2} />;
    }
    if (activeOrders.length === 0 && !activeTrip) {
      return (
        <EmptyState
          icon="navigate-outline"
          title="No active deliveries"
          body="Orders ready for pickup, purchase-completed orders and deliveries on the way to the customer appear here with the guided next step."
          action={
            <ZingoButton
              title="Browse available orders"
              variant="secondary"
              onPress={() => setTab("available")}
            />
          }
        />
      );
    }
    return (
      <View style={{ gap: 10 }}>
        {!online ? (
          <ZingoNotice tone="info">
            You are offline, but your active deliveries keep sharing GPS and
            stay visible here until completed.
          </ZingoNotice>
        ) : null}
        {activeTrip ? (
          <ActiveTripCard trip={activeTrip} onOpen={() => router.push("/trip")} />
        ) : null}
        {activeOrders.map((order) => (
          <ActiveOrderCard
            key={order.id}
            order={order}
            onOpen={() => openOrder(order.id)}
          />
        ))}
      </View>
    );
  }

  function renderHistory(kind: "delivered" | "cancelled") {
    const rows = kind === "delivered" ? delivered : cancelled;
    if (historyLoading && history.length === 0) {
      return <ListSkeleton count={2} />;
    }
    if (historyError && history.length === 0) {
      return (
        <EmptyState
          icon="cloud-offline-outline"
          title="Could not load history"
          body={historyError}
          action={
            <ZingoButton
              title="Try again"
              variant="secondary"
              onPress={() => void loadHistory()}
            />
          }
        />
      );
    }
    if (rows.length === 0) {
      return kind === "delivered" ? (
        <EmptyState
          icon="receipt-outline"
          title="No completed deliveries yet"
          body="Delivered orders and rider earnings appear here after you complete a delivery."
          action={
            <ZingoButton
              title="View active deliveries"
              variant="secondary"
              onPress={() => setTab("active")}
            />
          }
        />
      ) : (
        <EmptyState
          icon="close-circle-outline"
          title="No cancelled orders"
          body="Cancelled deliveries linked to your rider account are listed here for reference."
        />
      );
    }
    return (
      <View style={{ gap: 8 }}>
        {rows.map((row) => (
          <HistoryRowCard
            key={row.id}
            row={row}
            onPress={() => openOrder(row.id)}
          />
        ))}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader
        eyebrow="Delivery work"
        title="Orders"
        subtitle={
          online
            ? `${pool.length} nearby · ${openTrips.length} ${
                openTrips.length === 1 ? "trip" : "trips"
              } · within ${prefs.radiusKm} km`
            : "Go online to unlock the delivery pool"
        }
        right={
          <ZingoBadge tone={online ? "success" : "neutral"}>
            {online ? "Online" : "Offline"}
          </ZingoBadge>
        }
      />

      {/* Status chips stay pinned under the header so switching tabs never
          requires scrolling back to the top. */}
      <View style={{ paddingHorizontal: 14, paddingBottom: 4 }}>
        <ChipTabs<OrdersTab>
          options={tabOptions}
          value={tab}
          onChange={setTab}
        />
      </View>

      <ScreenScroll
        refreshing={refreshing}
        onRefresh={() => void handleRefresh()}
        contentStyle={{ paddingTop: 8, paddingBottom: 16, gap: 10 }}
      >
        {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}
        {actionError ? (
          <ZingoNotice tone="danger">{actionError}</ZingoNotice>
        ) : null}

        {tab === "available" && online ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.surface,
              paddingHorizontal: 10,
              paddingVertical: 4,
              minHeight: 44,
            }}
          >
            <Icon
              name={location.coords ? "navigate" : "navigate-outline"}
              size={15}
              color={location.coords ? colors.brand700 : colors.muted}
            />
            <ZingoText
              variant="caption"
              tone="muted"
              numberOfLines={1}
              style={{ flex: 1 }}
            >
              {location.coords
                ? `Searching ${prefs.radiusKm} km around you`
                : location.status === "denied"
                  ? "Location permission off"
                  : location.status === "requesting"
                    ? "Finding your GPS position…"
                    : "Waiting for GPS"}
            </ZingoText>
            {!location.coords ? (
              <TextAction
                label={
                  location.status === "requesting" ? "Locating…" : "Find GPS"
                }
                onPress={() => void handleFindLocation()}
              />
            ) : null}
            <TextAction
              label="Map"
              accessibilityLabel="Open the map tab"
              onPress={() => router.push("/(tabs)/map")}
            />
          </View>
        ) : null}

        {tab === "available" ? renderAvailable() : null}
        {tab === "accepted" ? renderAccepted() : null}
        {tab === "active" ? renderActive() : null}
        {tab === "completed" ? renderHistory("delivered") : null}
        {tab === "cancelled" ? renderHistory("cancelled") : null}

        {loading &&
        tab === "available" &&
        pool.length > 0 &&
        poolTab === "orders" ? (
          <ZingoText variant="caption" tone="subtle">
            Refreshing available deliveries…
          </ZingoText>
        ) : null}
      </ScreenScroll>
    </View>
  );
}

function ActiveTripCard({
  trip,
  onOpen,
}: {
  trip: RiderTrip;
  onOpen: () => void;
}) {
  const { colors } = useZingoTheme();
  const nextStop = trip.stops.find((stop) => stop.is_next) ?? null;
  const completedCount = trip.stops.filter(
    (stop) => stop.status === "completed",
  ).length;

  return (
    <View
      style={{
        backgroundColor: colors.brand900,
        borderRadius: 16,
        padding: 12,
        gap: 9,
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
          <Icon name="git-network-outline" size={16} color={colors.white} />
          <ZingoText variant="cardTitle" tone="onDark">
            Active trip · {trip.stops.length} stops
          </ZingoText>
        </View>
        <ZingoBadge tone="warning">{trip.zone_name}</ZingoBadge>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <View style={{ gap: 1 }}>
          <ZingoText variant="caption" tone="onDarkMuted">
            Payout
          </ZingoText>
          <ZingoText variant="cardTitle" tone="onDark">
            {formatBdt(trip.total_payout)}
          </ZingoText>
        </View>
        <View style={{ gap: 1 }}>
          <ZingoText variant="caption" tone="onDarkMuted">
            COD remaining
          </ZingoText>
          <ZingoText variant="cardTitle" tone="onDark">
            {formatBdt(trip.total_cod_remaining)}
          </ZingoText>
        </View>
      </View>

      <View style={{ gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <ZingoText variant="caption" tone="onDarkMuted">
            Stops completed
          </ZingoText>
          <ZingoText variant="caption" tone="onDark">
            {completedCount}/{trip.stops.length}
          </ZingoText>
        </View>
        <ProgressBar value={completedCount} max={trip.stops.length} />
      </View>

      {nextStop ? (
        <View
          style={{
            borderRadius: 12,
            backgroundColor: "rgba(255,255,255,0.08)",
            paddingHorizontal: 10,
            paddingVertical: 8,
            gap: 2,
          }}
        >
          <ZingoText variant="eyebrow" tone="onDarkMuted">
            NEXT STOP {nextStop.sequence}
          </ZingoText>
          <ZingoText variant="bodySmall" tone="onDark" numberOfLines={1}>
            {nextStop.label}
          </ZingoText>
          {nextStop.address || nextStop.area ? (
            <ZingoText
              variant="caption"
              tone="onDarkMuted"
              numberOfLines={1}
            >
              {[nextStop.address, nextStop.area].filter(Boolean).join(", ")}
            </ZingoText>
          ) : null}
        </View>
      ) : (
        <ZingoText variant="caption" tone="onDarkMuted">
          All trip stops are resolved. Open the trip to sync the final status.
        </ZingoText>
      )}

      <ZingoButton
        title="Continue trip"
        variant="secondary"
        size="sm"
        accessibilityLabel="Open active trip stop list"
        onPress={onOpen}
      />
    </View>
  );
}

function HistoryRowCard({
  row,
  onPress,
}: {
  row: RiderHistoryRow;
  onPress: () => void;
}) {
  const { colors } = useZingoTheme();
  const status: OrderStatus = row.status;
  const isCancelled = status === "cancelled";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Order ${row.order_number}, ${orderStatusLabel(
        status,
      )}. Open details.`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        minHeight: 58,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: pressed ? colors.surface2 : colors.surface,
        paddingHorizontal: 10,
        paddingVertical: 9,
      })}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          backgroundColor: isCancelled
            ? colors.dangerBackground
            : colors.brand50,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon
          name={
            isCancelled ? "close-circle-outline" : "checkmark-done-outline"
          }
          size={17}
          color={isCancelled ? colors.danger : colors.brand700}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <ZingoText
            variant="eyebrow"
            tone={isCancelled ? "muted" : "brand"}
            numberOfLines={1}
          >
            {row.order_number}
          </ZingoText>
          <ZingoBadge tone={orderStatusTone(status)}>
            {orderStatusLabel(status)}
          </ZingoBadge>
        </View>
        <ZingoText variant="caption" tone="muted" numberOfLines={1}>
          {row.delivery_address ||
            (isCancelled ? "Cancelled order" : "Delivered order")}
        </ZingoText>
        <ZingoText variant="caption" tone="subtle" numberOfLines={1}>
          {isCancelled
            ? `Placed ${formatDateTime(row.created_at)}`
            : formatDateTime(row.delivered_at)}{" "}
          · COD {formatBdt(row.total_payable)}
        </ZingoText>
      </View>
      <ZingoText
        variant="label"
        style={{ color: isCancelled ? colors.muted : colors.brand700 }}
      >
        {isCancelled ? "—" : `+${formatBdt(row.rider_cost)}`}
      </ZingoText>
    </Pressable>
  );
}
