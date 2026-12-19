import { useRouter } from "expo-router";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { ActiveTripPanel } from "@/components/ActiveTripPanel";
import { TileMap, type MapMarker } from "@/components/map/TileMap";
import {
  activeOrderMapMarkers,
  tripMapMarkers,
} from "@/components/map/markers";
import {
  SINGLE_ORDER_STEPS,
  WorkflowStepper,
  singleOrderStepIndex,
} from "@/components/WorkflowStepper";
import {
  EmptyState,
  Icon,
  ProgressBar,
  ScreenScroll,
  SectionTitle,
} from "@/components/ui";
import {
  formatBdt,
  formatKm,
  formatTime,
  orderStatusHint,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import { useRider } from "@/rider/RiderProvider";
import type { RiderActiveOrder } from "@/rider/types";

function nextActionFor(order: RiderActiveOrder): string {
  if (order.status === "out_for_delivery") {
    return "Head to the customer, collect the cash, then hold to complete the delivery.";
  }
  const allPicked =
    order.items.length > 0 &&
    order.items.every((item) => item.item_status === "purchased");
  if (allPicked) {
    return "Every item is collected. Hold to confirm pickup and unlock navigation.";
  }
  return "Collect each item at the pickup stop and tick it in the checklist.";
}

function ActiveOrderCard({
  order,
  onOpen,
}: {
  order: RiderActiveOrder;
  onOpen: () => void;
}) {
  const { colors, spacing } = useZingoTheme();
  const collected = order.items.filter(
    (item) => item.item_status === "purchased",
  ).length;
  const pickupDone = order.status === "out_for_delivery";
  const stepIndex = singleOrderStepIndex(order);
  const nextStop = order.pickup_stops.find((stop) => !stop.completed);

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.brand200,
        padding: spacing.md,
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <ZingoText variant="eyebrow" tone="brand">
            {order.order_number}
          </ZingoText>
          <ZingoText variant="caption" tone="subtle">
            {formatTime(order.created_at)}
          </ZingoText>
        </View>
        <ZingoBadge tone={orderStatusTone(order.status)}>
          {orderStatusLabel(order.status)}
        </ZingoBadge>
      </View>

      <WorkflowStepper
        steps={SINGLE_ORDER_STEPS}
        currentIndex={stepIndex}
        accessibilityLabel={`${order.order_number} delivery progress`}
      />

      <View style={{ gap: 3 }}>
        <ZingoText variant="cardTitle">
          {order.customer_name || "Customer"}
        </ZingoText>
        <ZingoText variant="bodySmall" tone="muted" numberOfLines={2}>
          {order.delivery_address}
        </ZingoText>
        <ZingoText variant="caption" tone="muted">
          {pickupDone
            ? `Deliver to customer · ${formatKm(order.distance_km)} route`
            : nextStop
              ? `Pickup: ${nextStop.label}${
                  nextStop.area ? ` · ${nextStop.area}` : ""
                }`
              : orderStatusHint(order.status)}
        </ZingoText>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <InfoBox label="Collect cash" value={formatBdt(order.total_payable)} />
        <InfoBox label="You earn" value={formatBdt(order.rider_cost)} />
      </View>

      {!pickupDone && order.items.length > 0 ? (
        <View style={{ gap: 5 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <ZingoText variant="caption" tone="muted">
              Items collected
            </ZingoText>
            <ZingoText variant="caption" style={{ color: colors.brand700 }}>
              {collected}/{order.items.length}
            </ZingoText>
          </View>
          <ProgressBar value={collected} max={order.items.length} />
        </View>
      ) : null}

      <View
        style={{
          borderRadius: 12,
          backgroundColor: colors.brand50,
          borderWidth: 1,
          borderColor: colors.brand200,
          paddingHorizontal: 10,
          paddingVertical: 8,
          flexDirection: "row",
          gap: 7,
        }}
      >
        <Icon name="arrow-forward-circle" size={16} color={colors.brand700} />
        <ZingoText
          variant="caption"
          style={{ flex: 1, color: colors.brand800 }}
        >
          {nextActionFor(order)}
        </ZingoText>
      </View>

      <ZingoButton
        title={pickupDone ? "Complete delivery" : "Continue pickup"}
        onPress={onOpen}
        accessibilityLabel={`Open ${order.order_number} ${
          pickupDone ? "delivery completion" : "pickup checklist"
        }`}
      />
    </View>
  );
}

function InfoBox({ label, value }: { label: string; value: string }) {
  const { colors } = useZingoTheme();
  return (
    <View
      style={{
        flex: 1,
        borderRadius: 12,
        backgroundColor: colors.surface2,
        paddingHorizontal: 10,
        paddingVertical: 8,
        gap: 2,
      }}
    >
      <ZingoText variant="caption" tone="muted">
        {label}
      </ZingoText>
      <ZingoText variant="cardTitle" style={{ color: colors.brand800 }}>
        {value}
      </ZingoText>
    </View>
  );
}

export default function ActiveScreen() {
  const {
    profile,
    mine,
    activeTrip,
    refreshing,
    refresh,
    error,
    loading,
    openTrips,
    location,
  } = useRider();
  const { spacing } = useZingoTheme();
  const router = useRouter();

  const tripOrderIds = new Set(
    (activeTrip?.orders ?? []).map((order) => order.id),
  );
  const singleOrders = mine.active.filter(
    (order) => !tripOrderIds.has(order.id),
  );
  const totalActive = singleOrders.length + (activeTrip ? 1 : 0);
  const online = profile?.is_available === true;

  const markers: MapMarker[] = [];
  singleOrders.forEach((order) => {
    markers.push(...activeOrderMapMarkers(order, null));
  });
  if (activeTrip) {
    markers.push(...tripMapMarkers(activeTrip, null));
  }
  if (location.coords) {
    markers.push({
      id: "rider",
      lat: location.coords.lat,
      lng: location.coords.lng,
      kind: "rider",
      label: "You",
    });
  }
  const mapCenter =
    location.coords ??
    (markers.length > 0
      ? {
          lat:
            markers.reduce((sum, marker) => sum + marker.lat, 0) /
            markers.length,
          lng:
            markers.reduce((sum, marker) => sum + marker.lng, 0) /
            markers.length,
        }
      : null);

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
      <SectionTitle
        title="Active delivery"
        subtitle={
          totalActive > 0
            ? `${totalActive} in progress · guided steps keep you on track`
            : "Claim an order to start the guided delivery flow"
        }
        action={
          totalActive > 0 ? (
            <ZingoBadge tone="success">{totalActive} live</ZingoBadge>
          ) : undefined
        }
      />

      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

      {!online && totalActive > 0 ? (
        <ZingoNotice tone="info">
          You are offline, but your active deliveries keep sharing GPS and stay
          visible here until completed.
        </ZingoNotice>
      ) : null}

      {totalActive === 0 ? (
        <EmptyState
          icon="navigate-outline"
          title="Nothing assigned right now"
          body={
            online
              ? "When you claim a nearby order or trip it appears here with the pickup checklist, proof photo and hold-to-confirm delivery steps."
              : "Go online from Home to see nearby Zingo website orders, then claim one to begin."
          }
          action={
            <ZingoButton
              title={
                online
                  ? openTrips.length > 0
                    ? "Browse available work"
                    : "View available orders"
                  : "Go to Home"
              }
              onPress={() =>
                online
                  ? router.push("/(tabs)/available")
                  : router.push("/(tabs)")
              }
            />
          }
        />
      ) : (
        <>
          <TileMap
            center={mapCenter}
            markers={markers}
            height={210}
            initialZoom={13}
            emptyTitle="Waiting for GPS"
            emptyBody="Your route pins still show below. Turn on location for live positioning."
            accessibilityLabel={`Map of ${totalActive} active deliveries and their stops`}
          />

          {activeTrip ? <ActiveTripPanel /> : null}

          {singleOrders.length > 0 ? (
            <View style={{ gap: spacing.md }}>
              {activeTrip ? (
                <ZingoText variant="eyebrow" tone="muted">
                  SINGLE ORDER DELIVERIES
                </ZingoText>
              ) : null}
              {singleOrders.map((order) => (
                <ActiveOrderCard
                  key={order.id}
                  order={order}
                  onOpen={() =>
                    router.push({
                      pathname: "/orders/[id]",
                      params: { id: order.id },
                    })
                  }
                />
              ))}
            </View>
          ) : null}
        </>
      )}

      {loading ? (
        <ZingoText variant="caption" tone="subtle">
          Loading active deliveries…
        </ZingoText>
      ) : null}
    </ScreenScroll>
  );
}
