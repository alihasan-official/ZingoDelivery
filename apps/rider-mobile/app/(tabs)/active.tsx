import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { ActiveTripPanel } from "@/components/ActiveTripPanel";
import {
  EmptyState,
  Icon,
  ProgressBar,
  ScreenScroll,
  SectionTitle,
} from "@/components/ui";
import {
  formatBdt,
  formatTime,
  orderStatusHint,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import { useRider } from "@/rider/RiderProvider";
import type { RiderActiveOrder } from "@/rider/types";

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

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open active delivery ${order.order_number}`}
      onPress={onOpen}
      style={{
        backgroundColor: colors.surface,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: colors.line,
        padding: spacing.md,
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
        <ZingoText variant="eyebrow" tone="brand">
          {order.order_number}
        </ZingoText>
        <ZingoBadge tone={orderStatusTone(order.status)}>
          {orderStatusLabel(order.status)}
        </ZingoBadge>
      </View>

      <View style={{ gap: 3 }}>
        <ZingoText variant="cardTitle">
          {order.customer_name || "Customer"}
        </ZingoText>
        <ZingoText variant="bodySmall" tone="muted" numberOfLines={2}>
          {order.delivery_address}
        </ZingoText>
        <ZingoText variant="caption" tone="subtle">
          {orderStatusHint(order.status)} · placed {formatTime(order.created_at)}
        </ZingoText>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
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
            Collect cash
          </ZingoText>
          <ZingoText variant="cardTitle" style={{ color: colors.brand800 }}>
            {formatBdt(order.total_payable)}
          </ZingoText>
        </View>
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
            Your earning
          </ZingoText>
          <ZingoText variant="cardTitle" style={{ color: colors.brand800 }}>
            {formatBdt(order.rider_cost)}
          </ZingoText>
        </View>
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
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <ZingoText variant="label" tone="brand">
          {pickupDone ? "Complete drop-off" : "Open pickup checklist"}
        </ZingoText>
        <Icon name="chevron-forward" size={18} color={colors.brand700} />
      </View>
    </Pressable>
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

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void refresh()}>
      <SectionTitle
        title="Active deliveries"
        subtitle={
          totalActive > 0
            ? `${totalActive} in progress · location sharing is on`
            : "Claim an available order to start delivering"
        }
      />

      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

      {!online && totalActive > 0 ? (
        <ZingoNotice tone="info">
          You are off duty, but your active deliveries keep sharing GPS and stay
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
              : "Go online on the Duty tab to see nearby Zingo website orders, then claim one to begin."
          }
          action={
            <ZingoButton
              title={
                online
                  ? openTrips.length > 0
                    ? "Browse available work"
                    : "View available orders"
                  : "Go to Duty tab"
              }
              onPress={() =>
                online
                  ? router.push("/(tabs)/available")
                  : router.push("/(tabs)")
              }
            />
          }
        />
      ) : null}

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

      {loading ? (
        <ZingoText variant="caption" tone="subtle">
          Loading active deliveries…
        </ZingoText>
      ) : null}
    </ScreenScroll>
  );
}
