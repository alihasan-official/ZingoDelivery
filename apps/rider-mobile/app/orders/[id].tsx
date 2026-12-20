import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import {
  ActiveOrderConfirmAction,
  DeliveryCashCard,
  DeliveryContactCard,
  PickupChecklist,
  useActiveOrderFlow,
} from "@/components/ActiveOrderActions";
import { IssueReportForm } from "@/components/IssueReportForm";
import { ProofUploader } from "@/components/ProofUploader";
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
  CollapsibleSection,
  EmptyState,
  Icon,
  ListSkeleton,
  PillButton,
  ScreenScroll,
  StatTile,
  StickyFooter,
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
import { activeOrderStage } from "@/lib/riderFlow";
import { claimOrder, loadRiderOrderHistory } from "@/rider/api";
import { mapsDirectionsUrl, mapsSearchUrl, telUrl } from "@/rider/geo";
import { useRider } from "@/rider/RiderProvider";
import type {
  OrderWithDistance,
  PickupStop,
  RiderActiveOrder,
  RiderHistoryRow,
} from "@/rider/types";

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
    setDuty,
    dutyBusy,
  } = useRider();
  const { colors } = useZingoTheme();

  const [historyOrder, setHistoryOrder] = useState<RiderHistoryRow | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyRetry, setHistoryRetry] = useState(0);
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
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);
    loadRiderOrderHistory(riderId, 100)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setHistoryError(result.error);
        setHistoryOrder(
          result.error
            ? null
            : (result.data.find((row) => row.id === orderId) ?? null),
        );
        setHistoryLoading(false);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setHistoryOrder(null);
        setHistoryError(
          "Could not load delivery history. Check your connection and try again.",
        );
        setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    orderId,
    riderId,
    historyRetry,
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

  async function handleGoOnline() {
    if (dutyBusy) {
      return;
    }
    const result = await setDuty(true);
    showToast(result.ok ? "success" : "error", result.message);
  }

  if (loading && !poolOrder && !activeOrder && !tripOrder && !historyOrder) {
    return (
      <ScreenScroll>
        <ListSkeleton count={2} />
      </ScreenScroll>
    );
  }

  if (historyLoading && !poolOrder && !activeOrder && !tripOrder && !historyOrder) {
    return (
      <ScreenScroll>
        <ListSkeleton count={2} />
      </ScreenScroll>
    );
  }

  if (!poolOrder && !activeOrder && !tripOrder && historyError) {
    return (
      <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
        <EmptyState
          icon="cloud-offline-outline"
          title="Could not load this delivery"
          body={historyError}
          action={
            <ZingoButton
              title="Try again"
              variant="secondary"
              onPress={() => setHistoryRetry((value) => value + 1)}
            />
          }
        />
      </ScreenScroll>
    );
  }

  if (!poolOrder && !activeOrder && !tripOrder && !historyOrder) {
    return (
      <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
        <EmptyState
          icon="document-text-outline"
          title="Delivery not found"
          body="This delivery is not in your nearby pool, active deliveries or history. It may have been claimed by another rider or cancelled."
          action={
            <ZingoButton
              title="Back to orders"
              onPress={() => router.replace("/(tabs)/orders")}
            />
          }
        />
      </ScreenScroll>
    );
  }

  if (activeOrder && !tripOrder) {
    return (
      <ActiveOrderDetail
        order={activeOrder}
        riderId={riderId}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
      />
    );
  }

  if (tripOrder) {
    const directionsUrl =
      tripOrder.delivery_lat !== null && tripOrder.delivery_lng !== null
        ? mapsDirectionsUrl(tripOrder.delivery_lat, tripOrder.delivery_lng)
        : mapsSearchUrl(tripOrder.delivery_address);
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas }}>
        <ScreenScroll
          refreshing={refreshing}
          onRefresh={() => void refresh()}
        >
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
              ? `This order is handled at trip stop ${tripStop.sequence}: ${tripStop.label}. Complete stops in sequence — the app unlocks the next stop automatically.`
              : "This order is part of an active delivery trip. Complete it from the trip stop list."}
          </ZingoNotice>

          <View style={{ flexDirection: "row", gap: 8 }}>
            <StatTile
              label="Rider earning"
              value={formatBdt(tripOrder.rider_cost)}
              icon="wallet-outline"
              tone="brand"
            />
            <StatTile
              label="Cash to collect"
              value={formatBdt(tripOrder.total_payable)}
              hint="COD"
              icon="cash-outline"
              tone="amber"
            />
          </View>

          <CollapsibleSection
            title="Customer & drop-off"
            subtitle={tripOrder.customer_name || "Customer"}
            icon="person-outline"
            defaultOpen
          >
            <View style={{ gap: 8 }}>
              {tripOrder.customer_phone ? (
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <Icon name="call-outline" size={14} color={colors.muted} />
                  <ZingoText variant="bodySmall">
                    {tripOrder.customer_phone}
                  </ZingoText>
                </View>
              ) : null}
              <View
                style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}
              >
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
                      openUrl(
                        directionsUrl,
                        "No maps app could open this address.",
                      )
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
            </View>
          </CollapsibleSection>

          {riderId ? (
            <IssueReportForm orderId={tripOrder.id} riderId={riderId} />
          ) : null}
        </ScreenScroll>
        <StickyFooter>
          <ZingoButton
            title="Open trip stop list"
            onPress={() => router.push("/trip")}
          />
        </StickyFooter>
      </View>
    );
  }

  if (poolOrder) {
    return (
      <PoolOrderDetail
        order={poolOrder}
        online={online}
        claiming={claiming}
        dutyBusy={dutyBusy}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        onClaim={confirmClaimPoolOrder}
        onGoOnline={() => void handleGoOnline()}
        onOpenUrl={openUrl}
        locationCoords={location.coords}
        radiusKm={prefs.radiusKm}
      />
    );
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
      {historyOrder ? <HistoryOrderDetail row={historyOrder} /> : null}
    </ScreenScroll>
  );
}

function ActiveOrderDetail({
  order,
  riderId,
  refreshing,
  onRefresh,
}: {
  order: RiderActiveOrder;
  riderId: string | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { colors } = useZingoTheme();
  const { location, prefs, showToast } = useRider();
  const flow = useActiveOrderFlow(order);
  const stage = activeOrderStage(order);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenScroll
        refreshing={refreshing}
        onRefresh={onRefresh}
        contentStyle={{ paddingBottom: 20 }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <ZingoText variant="eyebrow" tone="brand">
              {order.order_number}
            </ZingoText>
            <ZingoText variant="title1" numberOfLines={1}>
              {order.customer_name || "Customer"}
            </ZingoText>
            <ZingoText variant="caption" tone="muted">
              {orderStatusHint(order.status)} · placed{" "}
              {formatTime(order.created_at)}
            </ZingoText>
          </View>
          <ZingoBadge tone={orderStatusTone(order.status)}>
            {orderStatusLabel(order.status)}
          </ZingoBadge>
        </View>

        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.line,
            padding: 12,
            gap: 9,
          }}
        >
          <WorkflowStepper
            steps={SINGLE_ORDER_STEPS}
            currentIndex={singleOrderStepIndex(order)}
            accessibilityLabel={`${order.order_number} delivery progress`}
          />
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 7,
              borderRadius: 10,
              backgroundColor: colors.brand50,
              borderWidth: 1,
              borderColor: colors.brand200,
              paddingHorizontal: 9,
              paddingVertical: 8,
            }}
          >
            <Icon
              name="arrow-forward-circle"
              size={17}
              color={colors.brand700}
            />
            <View style={{ flex: 1, gap: 1 }}>
              <ZingoText
                variant="caption"
                style={{ color: colors.brand800, fontWeight: "800" }}
              >
                Next · {stage.label}
              </ZingoText>
              <ZingoText
                variant="caption"
                style={{ color: colors.brand800 }}
              >
                {stage.nextAction}
              </ZingoText>
            </View>
          </View>
        </View>

        {order.delivery_note ? (
          <View
            style={{
              backgroundColor: colors.warningBackground,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.warningBorder,
              paddingHorizontal: 11,
              paddingVertical: 9,
              gap: 3,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Icon
                name="chatbubble-ellipses-outline"
                size={14}
                color={colors.warningForeground}
              />
              <ZingoText
                variant="eyebrow"
                style={{ color: colors.warningForeground }}
              >
                DELIVERY INSTRUCTIONS
              </ZingoText>
            </View>
            <ZingoText
              variant="bodySmall"
              style={{ color: colors.warningForeground, fontWeight: "600" }}
            >
              {order.delivery_note}
            </ZingoText>
          </View>
        ) : null}

        <View style={{ flexDirection: "row", gap: 8 }}>
          <StatTile
            label="Rider earning"
            value={formatBdt(order.rider_cost)}
            hint={order.zone_name}
            icon="wallet-outline"
            tone="brand"
          />
          <StatTile
            label="Cash to collect"
            value={formatBdt(order.total_payable)}
            hint="COD"
            icon="cash-outline"
            tone="amber"
          />
        </View>

        {flow.pickupDone ? (
          <DeliveryCashCard order={order} flow={flow} />
        ) : null}

        <CollapsibleSection
          title="Shopping list & checklist"
          subtitle="Tick each item as collected at the store"
          icon="cube-outline"
          value={`${flow.pickedItemCount}/${order.items.length} collected`}
          defaultOpen
        >
          <PickupChecklist order={order} flow={flow} />
        </CollapsibleSection>

        <CollapsibleSection
          title="Requested stores"
          subtitle="Pickup preferences for this order"
          icon="storefront-outline"
          value={`${order.pickup_stops.length} ${
            order.pickup_stops.length === 1 ? "stop" : "stops"
          }`}
          defaultOpen={!flow.pickupDone}
        >
          {order.pickup_stops.length === 0 ? (
            <ZingoText variant="bodySmall" tone="muted">
              No pickup stops are listed. Collect the items and deliver to the
              customer.
            </ZingoText>
          ) : (
            order.pickup_stops.map((stop, index) => (
              <StopCard
                key={`${stop.label}:${index}`}
                stop={stop}
                index={index}
              />
            ))
          )}
        </CollapsibleSection>

        <CollapsibleSection
          title="Customer & drop-off"
          subtitle={order.delivery_address || "Drop-off details"}
          icon="person-outline"
          value={order.customer_name || "Customer"}
          defaultOpen
        >
          <DeliveryContactCard order={order} />
        </CollapsibleSection>

        <CollapsibleSection
          title="Route map"
          subtitle="Pickup stops, drop-off and your position"
          icon="map-outline"
          value={`${formatKm(order.distance_km)} route`}
        >
          <TileMap
            center={location.coords}
            markers={activeOrderMapMarkers(order, location.coords)}
            radiusKm={prefs.radiusKm}
            height={180}
            initialZoom={14}
            emptyTitle="Waiting for GPS"
            emptyBody="Pickup and drop-off pins still show when your location is available."
            accessibilityLabel={`Map of pickup stops and drop-off for ${order.order_number}`}
          />
          <ZingoText variant="caption" tone="muted">
            Pickup stops are amber, the customer drop-off is red and your
            position is green.
          </ZingoText>
        </CollapsibleSection>

        {flow.pickupDone ? (
          <CollapsibleSection
            title="Proof of delivery"
            subtitle="Optional handover photo for the customer and admin"
            icon="camera-outline"
            value="Optional"
          >
            <ProofUploader
              orderId={order.id}
              onUploaded={(uploaded) => {
                if (uploaded) {
                  showToast("success", "Proof photo attached to this delivery.");
                }
              }}
            />
          </CollapsibleSection>
        ) : null}

        {riderId ? (
          <IssueReportForm orderId={order.id} riderId={riderId} />
        ) : null}
      </ScreenScroll>

      <StickyFooter>
        <ActiveOrderConfirmAction flow={flow} order={order} />
      </StickyFooter>
    </View>
  );
}

function PoolOrderDetail({
  order,
  online,
  claiming,
  dutyBusy,
  refreshing,
  onRefresh,
  onClaim,
  onGoOnline,
  onOpenUrl,
  locationCoords,
  radiusKm,
}: {
  order: OrderWithDistance;
  online: boolean;
  claiming: boolean;
  dutyBusy: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onClaim: () => void;
  onGoOnline: () => void;
  onOpenUrl: (url: string, failure: string) => void;
  locationCoords: { lat: number; lng: number } | null;
  radiusKm: number;
}) {
  const { colors } = useZingoTheme();
  const pickupCount = order.pickup_stops.length;
  const dropoffDirections =
    order.delivery_lat !== null && order.delivery_lng !== null
      ? mapsDirectionsUrl(order.delivery_lat, order.delivery_lng)
      : mapsSearchUrl(order.delivery_address);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenScroll
        refreshing={refreshing}
        onRefresh={onRefresh}
        contentStyle={{ paddingBottom: 20 }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <ZingoText variant="eyebrow" tone="brand">
              {order.order_number}
            </ZingoText>
            <ZingoText variant="title1" numberOfLines={1}>
              Nearby order
            </ZingoText>
            <ZingoText variant="caption" tone="muted">
              {orderStatusHint(order.status)} · placed{" "}
              {formatTime(order.created_at)}
            </ZingoText>
          </View>
          <ZingoBadge tone={orderStatusTone(order.status)}>
            {orderStatusLabel(order.status)}
          </ZingoBadge>
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <StatTile
            label="Rider earning"
            value={formatBdt(order.rider_cost)}
            hint={order.zone_name}
            icon="wallet-outline"
            tone="brand"
          />
          <StatTile
            label="Cash to collect"
            value={formatBdt(order.total_payable)}
            hint="COD from customer"
            icon="cash-outline"
            tone="amber"
          />
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            paddingHorizontal: 10,
            paddingVertical: 8,
          }}
        >
          <Icon name="navigate-outline" size={15} color={colors.brand700} />
          <ZingoText
            variant="caption"
            tone="muted"
            numberOfLines={1}
            style={{ flex: 1 }}
          >
            Nearest{" "}
            {order.nearest_kind === "delivery"
              ? "drop-off"
              : order.nearest_kind === "pickup"
                ? "pickup"
                : "point"}{" "}
            · {formatKm(order.nearest_distance_km)} away
            {order.pickup_distance_km !== null
              ? ` · pickup ${formatKm(order.pickup_distance_km)}`
              : ""}
          </ZingoText>
        </View>

        <CollapsibleSection
          title="Shopping list & stores"
          subtitle="Items to collect and where to collect them"
          icon="storefront-outline"
          value={`${pickupCount} ${
            pickupCount === 1 ? "stop" : "stops"
          } · ${order.items.length} ${
            order.items.length === 1 ? "item" : "items"
          }`}
          defaultOpen
        >
          {pickupCount === 0 ? (
            <ZingoText variant="bodySmall" tone="muted">
              Pickup stops are not listed. Collect the items for this order,
              then deliver to the customer.
            </ZingoText>
          ) : (
            order.pickup_stops.map((stop, index) => (
              <StopCard
                key={`${stop.label}:${index}`}
                stop={stop}
                index={index}
              />
            ))
          )}

          <View style={{ height: 1, backgroundColor: colors.line }} />
          <ZingoText variant="label" tone="muted">
            SHOPPING LIST
          </ZingoText>
          {order.items.length === 0 ? (
            <ZingoText variant="bodySmall" tone="muted">
              Item list is not available for this order.
            </ZingoText>
          ) : (
            order.items.map((item, index) => (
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
        </CollapsibleSection>

        <CollapsibleSection
          title="Customer & drop-off"
          subtitle={order.delivery_address || "Drop-off details"}
          icon="location-outline"
          value={order.customer_name || "Customer"}
          defaultOpen
        >
          <View style={{ gap: 8 }}>
            <View
              style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}
            >
              <Icon name="location-outline" size={15} color={colors.muted} />
              <ZingoText variant="bodySmall" style={{ flex: 1 }}>
                {order.delivery_address || "Drop-off address hidden until claim"}
              </ZingoText>
            </View>
            <ZingoText variant="caption" tone="muted">
              {order.customer_name || "Customer"}
              {order.delivery_distance_km !== null
                ? ` · ${formatKm(order.delivery_distance_km)} from you`
                : ""}
            </ZingoText>
            <PillButton
              label="Preview drop-off on map"
              icon="map-outline"
              onPress={() =>
                onOpenUrl(
                  dropoffDirections,
                  "No maps app could open this address.",
                )
              }
            />
            <ZingoText variant="caption" tone="subtle">
              The customer phone number is shown after you claim the order.
            </ZingoText>
          </View>
        </CollapsibleSection>

        <CollapsibleSection
          title="Map preview"
          subtitle="Pickup stops and drop-off around you"
          icon="map-outline"
        >
          <TileMap
            center={locationCoords}
            markers={poolMapMarkers([order], locationCoords, 1)}
            radiusKm={radiusKm}
            height={180}
            initialZoom={14}
            emptyTitle="Waiting for GPS"
            emptyBody="Allow location access to see pickup and drop-off pins for this order."
            accessibilityLabel={`Map preview of pickup and drop-off for ${order.order_number}`}
          />
          <ZingoText variant="caption" tone="muted">
            Pickup stops are amber, the customer drop-off is red and your
            position is green. Distances are straight-line estimates.
          </ZingoText>
        </CollapsibleSection>
      </ScreenScroll>

      <StickyFooter
        hint={
          online
            ? `Collect ${formatBdt(
                order.total_payable,
              )} cash from the customer. Claiming reserves the order for you.`
            : undefined
        }
      >
        {online ? (
          <ZingoButton
            title={
              claiming
                ? "Claiming delivery…"
                : `Claim order · ${formatBdt(order.rider_cost)}`
            }
            loading={claiming}
            disabled={claiming}
            size="lg"
            onPress={onClaim}
          />
        ) : (
          <>
            <ZingoNotice tone="info">
              You are offline. Go online to claim this order before another
              rider does.
            </ZingoNotice>
            <ZingoButton
              title={dutyBusy ? "Going online…" : "Go online to claim"}
              loading={dutyBusy}
              disabled={dutyBusy}
              onPress={onGoOnline}
            />
          </>
        )}
      </StickyFooter>
    </View>
  );
}

function HistoryOrderDetail({ row }: { row: RiderHistoryRow }) {
  const { colors } = useZingoTheme();
  const isCancelled = row.status === "cancelled";

  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <ZingoText variant="eyebrow" tone="brand">
            {row.order_number}
          </ZingoText>
          <ZingoText variant="title1">
            {isCancelled ? "Cancelled order" : "Delivered order"}
          </ZingoText>
          <ZingoText variant="caption" tone="muted">
            {isCancelled
              ? `Placed ${formatDateTime(row.created_at)}`
              : `Completed ${formatDateTime(row.delivered_at)}`}
          </ZingoText>
        </View>
        <ZingoBadge tone={orderStatusTone(row.status)}>
          {orderStatusLabel(row.status)}
        </ZingoBadge>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <StatTile
          label="Rider earning"
          value={formatBdt(row.rider_cost)}
          hint={isCancelled ? "Cancelled delivery" : "Delivered payout"}
          icon="wallet-outline"
          tone="brand"
        />
        <StatTile
          label={isCancelled ? "Order value" : "Cash collected"}
          value={formatBdt(row.total_payable)}
          hint="COD"
          icon="cash-outline"
        />
      </View>

      <View
        style={{
          backgroundColor: colors.surface,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: colors.line,
          padding: 12,
          gap: 6,
        }}
      >
        <ZingoText variant="cardTitle">Drop-off</ZingoText>
        <ZingoText variant="bodySmall">
          {row.delivery_address || "Address not recorded"}
        </ZingoText>
        <ZingoText variant="caption" tone="muted">
          {isCancelled
            ? "This order was cancelled and is kept in your history for reference. Contact the Zingo admin team if you need help with it."
            : "This delivery is complete and stored in your history. It can no longer be changed."}
        </ZingoText>
      </View>
    </>
  );
}

function StopCard({ stop, index }: { stop: PickupStop; index: number }) {
  const { colors } = useZingoTheme();
  return (
    <View
      style={{
        borderRadius: 12,
        backgroundColor: colors.surface2,
        padding: 9,
        gap: 3,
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
        <ZingoText
          variant="bodySmall"
          numberOfLines={1}
          style={{ fontWeight: "800", flex: 1 }}
        >
          {index + 1}. {stop.label}
        </ZingoText>
        {stop.completed ? (
          <ZingoBadge tone="success">Collected</ZingoBadge>
        ) : null}
      </View>
      <ZingoText variant="caption" tone="muted">
        Pickup stop
        {stop.area ? ` · ${stop.area}` : ""}
      </ZingoText>
      {stop.items.length > 0 ? (
        <ZingoText variant="caption" tone="subtle">
          {stop.items.map((item) => `${item.name} ×${item.quantity}`).join(", ")}
        </ZingoText>
      ) : null}
    </View>
  );
}
