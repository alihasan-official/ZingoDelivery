import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoCard,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { ActiveOrderActions } from "@/components/ActiveOrderActions";
import { IssueReportForm } from "@/components/IssueReportForm";
import { TileMap } from "@/components/map/TileMap";
import {
  activeOrderMapMarkers,
  poolMapMarkers,
} from "@/components/map/markers";
import {
  SINGLE_ORDER_STEPS,
  WorkflowStepper,
  singleOrderStepIndex,
} from "@/components/WorkflowStepper";
import {
  EmptyState,
  Icon,
  PillButton,
  ScreenScroll,
  StatTile,
} from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import {
  formatBdt,
  formatDateTime,
  formatKm,
  formatTime,
  orderStatusHint,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import { claimOrder, loadRiderHistory } from "@/rider/api";
import { mapsDirectionsUrl, mapsSearchUrl, telUrl } from "@/rider/geo";
import { useRider } from "@/rider/RiderProvider";
import type { RiderHistoryRow } from "@/rider/types";

export default function RiderOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = typeof id === "string" ? id : "";
  const router = useRouter();
  const { session } = useAuth();
  const riderId = session?.user.id ?? null;
  const {
    pool,
    mine,
    activeTrip,
    profile,
    location,
    prefs,
    loading,
    refreshing,
    refresh,
    showToast,
  } = useRider();
  const { colors, spacing } = useZingoTheme();

  const [historyOrder, setHistoryOrder] = useState<RiderHistoryRow | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const poolOrder = pool.find((order) => order.id === orderId) ?? null;
  const activeOrder = mine.active.find((order) => order.id === orderId) ?? null;
  const tripOrder =
    activeTrip?.orders.find((order) => order.id === orderId) ?? null;
  const tripStop =
    activeTrip?.stops.find((stop) =>
      stop.orders.some((order) => order.order_id === orderId),
    ) ?? null;

  const online = profile?.is_available === true;

  useEffect(() => {
    if (!orderId || !riderId) {
      return;
    }
    if (poolOrder || activeOrder || tripOrder) {
      setHistoryOrder(null);
      setHistoryLoading(false);
      return;
    }
    let cancelled = false;
    setHistoryLoading(true);
    loadRiderHistory(riderId, 100)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setHistoryOrder(result.data.find((row) => row.id === orderId) ?? null);
        setHistoryLoading(false);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setHistoryOrder(null);
        setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    orderId,
    riderId,
    poolOrder?.id,
    activeOrder?.id,
    tripOrder?.id,
  ]);

  function openUrl(url: string, failure: string) {
    void Linking.openURL(url).catch(() => showToast("error", failure));
  }

  async function doClaimPoolOrder() {
    if (!poolOrder || claiming) {
      return;
    }
    setClaiming(true);
    const result = await claimOrder(poolOrder.id);
    setClaiming(false);
    if (!result.ok) {
      showToast("error", result.message);
      void refresh(true);
      return;
    }
    showToast("success", result.message);
    await refresh(true);
  }

  function confirmClaimPoolOrder() {
    if (!poolOrder || claiming) {
      return;
    }
    Alert.alert(
      `Claim ${poolOrder.order_number}?`,
      `You earn ${formatBdt(poolOrder.rider_cost)} and collect ${formatBdt(
        poolOrder.total_payable,
      )} cash from the customer. The order is reserved for you once claimed.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Claim order", onPress: () => void doClaimPoolOrder() },
      ],
    );
  }

  async function handleRefresh() {
    await refresh();
  }

  if (loading && !poolOrder && !activeOrder && !tripOrder && !historyOrder) {
    return (
      <ScreenScroll>
        <ZingoText variant="bodySmall" tone="muted">
          Loading delivery details…
        </ZingoText>
      </ScreenScroll>
    );
  }

  if (historyLoading && !poolOrder && !activeOrder && !tripOrder && !historyOrder) {
    return (
      <ScreenScroll>
        <ZingoText variant="bodySmall" tone="muted">
          Looking up this delivery…
        </ZingoText>
      </ScreenScroll>
    );
  }

  if (!poolOrder && !activeOrder && !tripOrder && !historyOrder) {
    return (
      <ScreenScroll refreshing={refreshing} onRefresh={() => void handleRefresh()}>
        <EmptyState
          icon="document-text-outline"
          title="Delivery not found"
          body="This delivery is not in your nearby pool, active deliveries or completed history. It may have been claimed by another rider or cancelled."
          action={
            <ZingoButton
              title="Back to active deliveries"
              onPress={() => router.replace("/(tabs)/active")}
            />
          }
        />
      </ScreenScroll>
    );
  }

  if (activeOrder && !tripOrder) {
    return (
      <ScreenScroll refreshing={refreshing} onRefresh={() => void handleRefresh()}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <ZingoText variant="eyebrow" tone="brand">
              {activeOrder.order_number}
            </ZingoText>
            <ZingoText variant="title1">
              {orderStatusLabel(activeOrder.status)}
            </ZingoText>
            <ZingoText variant="caption" tone="muted">
              {orderStatusHint(activeOrder.status)} · placed{" "}
              {formatTime(activeOrder.created_at)}
            </ZingoText>
          </View>
          <ZingoBadge tone={orderStatusTone(activeOrder.status)}>
            {orderStatusLabel(activeOrder.status)}
          </ZingoBadge>
        </View>

        <ZingoCard style={{ gap: 10 }}>
          <WorkflowStepper
            steps={SINGLE_ORDER_STEPS}
            currentIndex={singleOrderStepIndex(activeOrder)}
            accessibilityLabel={`${activeOrder.order_number} delivery progress`}
          />
          <TileMap
            center={location.coords}
            markers={activeOrderMapMarkers(activeOrder, location.coords)}
            height={200}
            initialZoom={14}
            emptyTitle="Waiting for GPS"
            emptyBody="Pickup and drop-off pins still show when your location is available."
            accessibilityLabel={`Map of pickup stops and drop-off for ${activeOrder.order_number}`}
          />
          <ZingoText variant="caption" tone="muted">
            {activeOrder.status === "out_for_delivery"
              ? "Head to the customer, collect cash, then complete the delivery below."
              : "Collect every item at the pickup stop, tick the checklist, then hold to confirm pickup."}
          </ZingoText>
        </ZingoCard>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <StatTile
            label="Rider earning"
            value={formatBdt(activeOrder.rider_cost)}
            hint={activeOrder.zone_name}
            icon="wallet-outline"
            tone="brand"
          />
          <StatTile
            label="Cash to collect"
            value={formatBdt(activeOrder.total_payable)}
            hint="COD"
            icon="cash-outline"
            tone="amber"
          />
        </View>

        <ZingoCard style={{ gap: 10 }}>
          <ZingoText variant="cardTitle">Order contents</ZingoText>
          {activeOrder.items.length === 0 ? (
            <ZingoText variant="bodySmall" tone="muted">
              Item list is not available for this order.
            </ZingoText>
          ) : (
            activeOrder.items.map((item, index) => (
              <View
                key={`${item.name}:${index}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <ZingoText variant="bodySmall" style={{ flex: 1 }}>
                  {item.name}
                </ZingoText>
                <ZingoBadge tone="neutral">×{item.quantity}</ZingoBadge>
              </View>
            ))
          )}
        </ZingoCard>

        <ActiveOrderActions order={activeOrder} />

        {riderId ? (
          <IssueReportForm orderId={activeOrder.id} riderId={riderId} />
        ) : null}
      </ScreenScroll>
    );
  }

  if (tripOrder) {
    const directionsUrl =
      tripOrder.delivery_lat !== null && tripOrder.delivery_lng !== null
        ? mapsDirectionsUrl(tripOrder.delivery_lat, tripOrder.delivery_lng)
        : mapsSearchUrl(tripOrder.delivery_address);
    return (
      <ScreenScroll refreshing={refreshing} onRefresh={() => void handleRefresh()}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <ZingoText variant="eyebrow" tone="brand">
              {tripOrder.order_number}
            </ZingoText>
            <ZingoText variant="title1">Trip delivery</ZingoText>
            <ZingoText variant="caption" tone="muted">
              {orderStatusLabel(tripOrder.status)} · placed{" "}
              {formatTime(tripOrder.created_at)}
            </ZingoText>
          </View>
          <ZingoBadge tone={orderStatusTone(tripOrder.status)}>
            {orderStatusLabel(tripOrder.status)}
          </ZingoBadge>
        </View>

        <ZingoNotice tone="info">
          {tripStop
            ? `This order is handled at trip stop: ${tripStop.label}. Complete stops in sequence from the Active tab — the app unlocks the next stop automatically.`
            : "This order is part of an active delivery trip. Complete it from the trip stop list on the Active tab."}
        </ZingoNotice>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <StatTile
            label="Rider earning"
            value={formatBdt(tripOrder.rider_cost)}
            icon="wallet-outline"
            tone="brand"
          />
          <StatTile
            label="Cash to collect"
            value={formatBdt(tripOrder.total_payable)}
            icon="cash-outline"
            tone="amber"
          />
        </View>

        <ZingoCard style={{ gap: 10 }}>
          <ZingoText variant="cardTitle">
            {tripOrder.customer_name || "Customer"}
          </ZingoText>
          {tripOrder.customer_phone ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="call-outline" size={14} color={colors.muted} />
              <ZingoText variant="bodySmall">{tripOrder.customer_phone}</ZingoText>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
            <Icon name="location-outline" size={15} color={colors.muted} />
            <ZingoText variant="bodySmall" style={{ flex: 1 }}>
              {tripOrder.delivery_address}
            </ZingoText>
          </View>
          <ZingoText variant="caption" tone="muted">
            Route distance {formatKm(tripOrder.distance_km)}
          </ZingoText>

          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <PillButton
                label="Navigate"
                icon="navigate-outline"
                tone="brand"
                onPress={() =>
                  openUrl(directionsUrl, "No maps app could open this address.")
                }
              />
            </View>
            {tripOrder.customer_phone ? (
              <View style={{ flex: 1 }}>
                <PillButton
                  label="Call customer"
                  icon="call-outline"
                  onPress={() =>
                    openUrl(
                      telUrl(tripOrder.customer_phone as string),
                      "Calling is not available on this device.",
                    )
                  }
                />
              </View>
            ) : null}
          </View>
        </ZingoCard>

        <ZingoButton
          title="Open trip stop list"
          onPress={() => router.push("/(tabs)/active")}
        />

        {riderId ? (
          <IssueReportForm orderId={tripOrder.id} riderId={riderId} />
        ) : null}
      </ScreenScroll>
    );
  }

  if (poolOrder) {
    const pickupCount = poolOrder.pickup_stops.length;
    const dropoffDirections =
      poolOrder.delivery_lat !== null && poolOrder.delivery_lng !== null
        ? mapsDirectionsUrl(poolOrder.delivery_lat, poolOrder.delivery_lng)
        : mapsSearchUrl(poolOrder.delivery_address);
    return (
      <ScreenScroll refreshing={refreshing} onRefresh={() => void handleRefresh()}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <ZingoText variant="eyebrow" tone="brand">
              {poolOrder.order_number}
            </ZingoText>
            <ZingoText variant="title1">Nearby order preview</ZingoText>
            <ZingoText variant="caption" tone="muted">
              {orderStatusHint(poolOrder.status)} · placed{" "}
              {formatTime(poolOrder.created_at)}
            </ZingoText>
          </View>
          <ZingoBadge tone={orderStatusTone(poolOrder.status)}>
            {orderStatusLabel(poolOrder.status)}
          </ZingoBadge>
        </View>

        <ZingoCard style={{ gap: 8 }}>
          <TileMap
            center={location.coords}
            markers={poolMapMarkers([poolOrder], location.coords, 1)}
            radiusKm={prefs.radiusKm}
            height={200}
            initialZoom={14}
            emptyTitle="Waiting for GPS"
            emptyBody="Allow location access to see pickup and drop-off pins for this order."
            accessibilityLabel={`Map preview of pickup and drop-off for ${poolOrder.order_number}`}
          />
          <ZingoText variant="caption" tone="muted">
            Pickup stops are amber, the customer drop-off is red and your
            position is green. Distances are straight-line estimates.
          </ZingoText>
        </ZingoCard>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <StatTile
            label="Rider earning"
            value={formatBdt(poolOrder.rider_cost)}
            hint={poolOrder.zone_name}
            icon="wallet-outline"
            tone="brand"
          />
          <StatTile
            label="Cash to collect"
            value={formatBdt(poolOrder.total_payable)}
            hint="COD from customer"
            icon="cash-outline"
            tone="amber"
          />
          <StatTile
            label="Nearest point"
            value={formatKm(poolOrder.nearest_distance_km)}
            hint={
              poolOrder.nearest_kind === "delivery"
                ? "Drop-off distance"
                : poolOrder.nearest_kind === "pickup"
                  ? "Pickup distance"
                  : "Distance"
            }
            icon="navigate-outline"
          />
        </View>

        {!online ? (
          <ZingoNotice tone="info">
            You are offline. Go online from the Home tab to claim this order
            before another rider does.
          </ZingoNotice>
        ) : null}

        <ZingoCard style={{ gap: 10 }}>
          <ZingoText variant="cardTitle">
            Pickup {pickupCount === 1 ? "stop" : "stops"}
          </ZingoText>
          {pickupCount === 0 ? (
            <ZingoText variant="bodySmall" tone="muted">
              Collect the items for this order, then deliver to the customer.
            </ZingoText>
          ) : (
            poolOrder.pickup_stops.map((stop, index) => (
              <View
                key={`${stop.label}:${index}`}
                style={{
                  borderRadius: 12,
                  backgroundColor: colors.surface2,
                  padding: 10,
                  gap: 3,
                }}
              >
                <ZingoText variant="body" style={{ fontWeight: "800" }}>
                  {stop.label}
                </ZingoText>
                <ZingoText variant="caption" tone="muted">
                  Supplier pickup
                  {stop.area ? ` · ${stop.area}` : ""}
                </ZingoText>
                {stop.items.length > 0 ? (
                  <ZingoText variant="caption" tone="subtle">
                    {stop.items
                      .map((item) => `${item.name} ×${item.quantity}`)
                      .join(", ")}
                  </ZingoText>
                ) : null}
              </View>
            ))
          )}
        </ZingoCard>

        <ZingoCard style={{ gap: 10 }}>
          <ZingoText variant="cardTitle">Drop-off</ZingoText>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
            <Icon name="location-outline" size={16} color={colors.muted} />
            <View style={{ flex: 1, gap: 2 }}>
              <ZingoText variant="bodySmall">
                {poolOrder.delivery_address || "Drop-off address hidden until claim"}
              </ZingoText>
              <ZingoText variant="caption" tone="muted">
                {poolOrder.customer_name || "Customer"}
                {poolOrder.delivery_distance_km !== null
                  ? ` · ${formatKm(poolOrder.delivery_distance_km)} from you`
                  : ""}
              </ZingoText>
            </View>
          </View>
          <PillButton
            label="Preview drop-off on map"
            icon="map-outline"
            onPress={() =>
              openUrl(dropoffDirections, "No maps app could open this address.")
            }
          />
          <ZingoText variant="caption" tone="subtle">
            The customer phone number is shown after you claim the order.
          </ZingoText>
        </ZingoCard>

        <ZingoCard style={{ gap: 10 }}>
          <ZingoText variant="cardTitle">Order items</ZingoText>
          {poolOrder.items.length === 0 ? (
            <ZingoText variant="bodySmall" tone="muted">
              Item list is not available for this order.
            </ZingoText>
          ) : (
            poolOrder.items.map((item, index) => (
              <View
                key={`${item.name}:${index}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <ZingoText variant="bodySmall" style={{ flex: 1 }}>
                  {item.name}
                </ZingoText>
                <ZingoBadge tone="neutral">×{item.quantity}</ZingoBadge>
              </View>
            ))
          )}
        </ZingoCard>

        {online ? (
          <ZingoButton
            title={claiming ? "Claiming delivery…" : "Claim this delivery"}
            loading={claiming}
            disabled={claiming}
            size="lg"
            onPress={confirmClaimPoolOrder}
          />
        ) : null}

        <ZingoText variant="caption" tone="subtle" style={{ paddingHorizontal: spacing.xs }}>
          Claiming reserves the order for you and opens the pickup checklist.
          Maximum 2 active orders and a {formatBdt(5000)} COD holding limit apply.
        </ZingoText>
      </ScreenScroll>
    );
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void handleRefresh()}>
      {historyOrder ? (
        <>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <ZingoText variant="eyebrow" tone="brand">
                {historyOrder.order_number}
              </ZingoText>
              <ZingoText variant="title1">Delivered order</ZingoText>
              <ZingoText variant="caption" tone="muted">
                Completed {formatDateTime(historyOrder.delivered_at)}
              </ZingoText>
            </View>
            <ZingoBadge tone="success">Delivered</ZingoBadge>
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <StatTile
              label="Rider earning"
              value={formatBdt(historyOrder.rider_cost)}
              icon="wallet-outline"
              tone="brand"
            />
            <StatTile
              label="Cash collected"
              value={formatBdt(historyOrder.total_payable)}
              icon="cash-outline"
            />
          </View>

          <ZingoCard style={{ gap: 8 }}>
            <ZingoText variant="cardTitle">Drop-off</ZingoText>
            <ZingoText variant="bodySmall">
              {historyOrder.delivery_address || "Address not recorded"}
            </ZingoText>
            <ZingoText variant="caption" tone="muted">
              This delivery is complete and stored in your history. It can no
              longer be changed.
            </ZingoText>
          </ZingoCard>
        </>
      ) : null}
    </ScreenScroll>
  );
}
