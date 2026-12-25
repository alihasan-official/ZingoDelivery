import { memo } from "react";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoFlex,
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

/** Compact multi-order delivery trip offer in the Available pool. */
export const TripCard = memo(function TripCard({
  trip,
  fresh = false,
  onClaim,
  claiming = false,
  claimDisabled = false,
}: {
  trip: TripWithDistance;
  fresh?: boolean;
  onClaim: () => void;
  claiming?: boolean;
  claimDisabled?: boolean;
}) {
  const { colors } = useZingoTheme();
  return (
    <ZingoFlex
      direction="column"
      spacing={9}
      style={{
        backgroundColor: colors.surface,
        borderRadius: 16,
        borderWidth: fresh ? 2 : 1,
        borderColor: fresh ? colors.brand500 : colors.line,
        padding: 12,
      }}
    >
      <ZingoFlex
        direction="row"
        spacing={8}
        alignItems="center"
        justifyContent="space-between"
      >
        <ZingoFlex
          direction="row"
          spacing={6}
          alignItems="center"
          style={{ flexShrink: 1 }}
        >
          <Icon name="git-network-outline" size={15} color={colors.brand700} />
          <ZingoText variant="eyebrow" tone="brand" numberOfLines={1}>
            TRIP · {trip.order_count} ORDERS
          </ZingoText>
          {fresh ? <ZingoBadge tone="warning">New</ZingoBadge> : null}
        </ZingoFlex>
        <ZingoBadge tone="brand">{trip.zone_name}</ZingoBadge>
      </ZingoFlex>

      <ZingoFlex
        direction="row"
        spacing={10}
        alignItems="center"
        justifyContent="space-between"
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <ZingoText variant="caption" tone="muted">
            Trip payout
          </ZingoText>
          <ZingoText
            variant="price"
            numberOfLines={1}
            style={{ fontSize: 20, lineHeight: 24, color: colors.brand800 }}
          >
            {formatBdt(trip.total_payout)}
          </ZingoText>
        </View>
        <ZingoFlex direction="column" spacing={1} alignItems="flex-end">
          <ZingoText variant="label" style={{ color: colors.brand700 }}>
            {formatKm(trip.distance_km ?? trip.estimated_distance_km)}
          </ZingoText>
          <ZingoText variant="caption" tone="subtle">
            {formatMinutes(trip.estimated_duration_min)} route
          </ZingoText>
        </ZingoFlex>
      </ZingoFlex>

      <ZingoFlex direction="row" spacing={5} style={{ flexWrap: "wrap" }}>
        <Chip icon="location-outline" label={`${trip.stop_count} stops`} />
        <Chip
          icon="time-outline"
          label={`${trip.pending_stop_count} pending`}
        />
        <Chip
          icon="cash-outline"
          label={`COD ${formatBdt(trip.total_cod)}`}
        />
      </ZingoFlex>

      {trip.orders.length > 0 ? (
        <ZingoFlex direction="column" spacing={3}>
          {trip.orders.slice(0, 2).map((order) => (
            <ZingoFlex
              key={order.id}
              direction="row"
              spacing={6}
              alignItems="center"
            >
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: colors.brand500,
                }}
              />
              <ZingoText
                variant="caption"
                tone="muted"
                numberOfLines={1}
                style={{ flex: 1 }}
              >
                {order.order_number} · {order.delivery_address || "Drop-off"}
              </ZingoText>
              <ZingoText variant="caption" tone="subtle">
                {formatTime(order.created_at)}
              </ZingoText>
            </ZingoFlex>
          ))}
          {trip.orders.length > 2 ? (
            <ZingoText variant="caption" tone="subtle">
              +{trip.orders.length - 2} more orders in this trip
            </ZingoText>
          ) : null}
        </ZingoFlex>
      ) : null}

      <ZingoButton
        title={
          claiming
            ? "Claiming trip…"
            : claimDisabled
              ? "Another claim is in progress"
              : `Claim trip · ${formatBdt(trip.total_payout)}`
        }
        loading={claiming}
        disabled={claiming || claimDisabled}
        accessibilityLabel={`Claim trip with ${trip.order_count} orders for ${formatBdt(
          trip.total_payout,
        )}`}
        onPress={onClaim}
      />
    </ZingoFlex>
  );
});

function Chip({
  icon,
  label,
}: {
  icon: "location-outline" | "time-outline" | "cash-outline";
  label: string;
}) {
  const { colors } = useZingoTheme();
  return (
    <ZingoFlex
      direction="row"
      spacing={4}
      alignItems="center"
      style={{
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.line,
        paddingHorizontal: 7,
        paddingVertical: 3,
      }}
    >
      <Icon name={icon} size={11} color={colors.muted} />
      <ZingoText variant="caption" tone="muted" style={{ fontSize: 10.5 }}>
        {label}
      </ZingoText>
    </ZingoFlex>
  );
}
