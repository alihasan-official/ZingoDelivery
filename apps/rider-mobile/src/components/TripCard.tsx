import { View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { Icon } from "@/components/ui";
import {
  formatBdt,
  formatKm,
  formatMinutes,
  formatTime,
} from "@/lib/format";
import type { TripWithDistance } from "@/rider/types";

/** Multi-order delivery trip offer in the Available pool. */
export function TripCard({
  trip,
  fresh = false,
  onClaim,
  claiming = false,
}: {
  trip: TripWithDistance;
  fresh?: boolean;
  onClaim: () => void;
  claiming?: boolean;
}) {
  const { colors, spacing } = useZingoTheme();
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 18,
        borderWidth: fresh ? 1.5 : 1,
        borderColor: fresh ? colors.brand500 : colors.line,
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
          <Icon name="git-network-outline" size={17} color={colors.brand700} />
          <ZingoText variant="eyebrow" tone="brand">
            DELIVERY TRIP
          </ZingoText>
          {fresh ? <ZingoBadge tone="warning">New</ZingoBadge> : null}
        </View>
        <ZingoBadge tone="brand">{trip.zone_name}</ZingoBadge>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <ZingoText variant="title2" style={{ color: colors.brand800 }}>
            {formatBdt(trip.total_payout)}
          </ZingoText>
          <ZingoText variant="caption" tone="muted">
            Total payout for {trip.order_count}{" "}
            {trip.order_count === 1 ? "order" : "orders"}
          </ZingoText>
        </View>
        <View style={{ alignItems: "flex-end", gap: 3 }}>
          <ZingoText variant="label" style={{ color: colors.brand700 }}>
            {formatKm(trip.estimated_distance_km)} route
          </ZingoText>
          <ZingoText variant="caption" tone="subtle">
            {trip.distance_km !== null
              ? `${formatKm(trip.distance_km)} from you · `
              : ""}
            {formatMinutes(trip.estimated_duration_min)}
          </ZingoText>
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <TripFact
          icon="location-outline"
          label={`${trip.stop_count} ${trip.stop_count === 1 ? "stop" : "stops"}`}
        />
        <TripFact
          icon="time-outline"
          label={`${trip.pending_stop_count} pending`}
        />
        <TripFact
          icon="cash-outline"
          label={`${formatBdt(trip.total_cod)} COD`}
        />
      </View>

      <View style={{ gap: 5 }}>
        {trip.orders.slice(0, 3).map((order) => (
          <View
            key={order.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderRadius: 10,
              backgroundColor: colors.surface2,
              paddingHorizontal: 10,
              paddingVertical: 7,
            }}
          >
            <Icon name="cube-outline" size={14} color={colors.muted} />
            <View style={{ flex: 1, gap: 1 }}>
              <ZingoText variant="label">{order.order_number}</ZingoText>
              <ZingoText variant="caption" tone="muted" numberOfLines={1}>
                {order.customer_name || "Customer"} · {order.delivery_address}
              </ZingoText>
            </View>
            <ZingoText variant="label" tone="muted">
              COD {formatBdt(order.total_payable)}
            </ZingoText>
          </View>
        ))}
        {trip.orders.length > 3 ? (
          <ZingoText variant="caption" tone="muted">
            +{trip.orders.length - 3} more{" "}
            {trip.orders.length - 3 === 1 ? "order" : "orders"}
          </ZingoText>
        ) : null}
      </View>

      <ZingoText variant="caption" tone="subtle">
        Claimed at {formatTime(trip.claimed_at)} · drops must follow stop order
      </ZingoText>

      <ZingoButton
        title={claiming ? "Claiming trip…" : "Claim trip"}
        loading={claiming}
        disabled={claiming}
        onPress={onClaim}
      />
    </View>
  );
}

function TripFact({
  icon,
  label,
}: {
  icon: "location-outline" | "time-outline" | "cash-outline";
  label: string;
}) {
  const { colors } = useZingoTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        borderRadius: 999,
        backgroundColor: colors.brand50,
        borderWidth: 1,
        borderColor: colors.brand100,
        paddingHorizontal: 9,
        paddingVertical: 4,
      }}
    >
      <Icon name={icon} size={12} color={colors.brand700} />
      <ZingoText variant="caption" style={{ color: colors.brand800 }}>
        {label}
      </ZingoText>
    </View>
  );
}
