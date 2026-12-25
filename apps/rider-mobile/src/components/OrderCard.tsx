import { memo } from "react";
import { Pressable, View } from "react-native";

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
  formatTime,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import type { OrderWithDistance } from "@/rider/types";

/** Compact nearby pool offer card shown on Orders, Home and the offer sheet. */
export const OrderCard = memo(function OrderCard({
  order,
  fresh = false,
  onOpen,
  onClaim,
  claiming = false,
  claimDisabled = false,
  showClaim = true,
}: {
  order: OrderWithDistance;
  fresh?: boolean;
  onOpen?: () => void;
  onClaim?: () => void;
  claiming?: boolean;
  claimDisabled?: boolean;
  showClaim?: boolean;
  compact?: boolean;
}) {
  const { colors } = useZingoTheme();
  const pickupCount = order.pickup_stops.length;
  const pickupLabel =
    pickupCount > 0
      ? `${pickupCount} pickup ${pickupCount === 1 ? "stop" : "stops"}`
      : "Pickup stop";
  const pickupNames = order.pickup_stops
    .map((stop) => stop.label)
    .filter(Boolean)
    .join(" → ");
  const itemPreview = order.items
    .slice(0, 2)
    .map((item) => `${item.name} ×${item.quantity}`)
    .join(", ");
  const hiddenItems = order.items.length - 2;

  return (
    <ZingoFlex
      direction="column"
      spacing={8}
      style={{
        backgroundColor: colors.surface,
        borderRadius: 16,
        borderWidth: fresh ? 2 : 1,
        borderColor: fresh ? colors.brand500 : colors.line,
        padding: 12,
      }}
    >
      <Pressable
        accessibilityRole={onOpen ? "button" : undefined}
        accessibilityLabel={
          onOpen
            ? `Order ${order.order_number}, ${formatBdt(
                order.rider_cost,
              )} rider earning, ${formatKm(
                order.nearest_distance_km,
              )} away. Open details.`
            : undefined
        }
        accessibilityState={{ disabled: !onOpen }}
        disabled={!onOpen}
        onPress={onOpen}
        style={{ gap: 8 }}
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
            <ZingoText variant="eyebrow" tone="brand" numberOfLines={1}>
              {order.order_number}
            </ZingoText>
            {fresh ? <ZingoBadge tone="warning">New</ZingoBadge> : null}
          </ZingoFlex>
          <ZingoBadge tone={orderStatusTone(order.status)}>
            {orderStatusLabel(order.status)}
          </ZingoBadge>
        </ZingoFlex>

        <ZingoFlex
          direction="row"
          spacing={10}
          alignItems="center"
          justifyContent="space-between"
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <ZingoText variant="caption" tone="muted">
              You earn
            </ZingoText>
            <ZingoText
              variant="price"
              numberOfLines={1}
              style={{ fontSize: 20, lineHeight: 24, color: colors.brand800 }}
            >
              {formatBdt(order.rider_cost)}
            </ZingoText>
          </View>
          <ZingoFlex direction="column" spacing={2} alignItems="flex-end">
            {order.nearest_distance_km !== null ? (
              <ZingoFlex
                direction="row"
                spacing={4}
                alignItems="center"
                style={{
                  borderRadius: 999,
                  backgroundColor: colors.brand50,
                  borderWidth: 1,
                  borderColor: colors.brand200,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                }}
              >
                <Icon name="navigate" size={11} color={colors.brand700} />
                <ZingoText variant="caption" style={{ color: colors.brand700 }}>
                  {formatKm(order.nearest_distance_km)} away
                </ZingoText>
              </ZingoFlex>
            ) : null}
            <ZingoText variant="caption" tone="subtle" numberOfLines={1}>
              {order.zone_name}
            </ZingoText>
          </ZingoFlex>
        </ZingoFlex>

        <ZingoFlex direction="column" spacing={5}>
          <ZingoFlex direction="row" spacing={7} alignItems="flex-start">
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 7,
                backgroundColor: "#FEF3C7",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="storefront" size={12} color="#B45309" />
            </View>
            <ZingoFlex direction="column" spacing={0} style={{ flex: 1 }}>
              <ZingoText
                variant="bodySmall"
                style={{ fontWeight: "800", fontSize: 12.5 }}
              >
                {pickupLabel}
                {order.pickup_distance_km !== null
                  ? ` · ${formatKm(order.pickup_distance_km)}`
                  : ""}
              </ZingoText>
              {pickupNames ? (
                <ZingoText variant="caption" tone="muted" numberOfLines={1}>
                  {pickupNames}
                </ZingoText>
              ) : null}
            </ZingoFlex>
          </ZingoFlex>

          <ZingoFlex direction="row" spacing={7} alignItems="flex-start">
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 7,
                backgroundColor: colors.dangerBackground,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="location" size={12} color={colors.danger} />
            </View>
            <ZingoFlex direction="column" spacing={0} style={{ flex: 1 }}>
              <ZingoText
                variant="bodySmall"
                numberOfLines={2}
                style={{ fontSize: 12.5 }}
              >
                {order.delivery_address || "Drop-off pin shared after claim"}
              </ZingoText>
              <ZingoText variant="caption" tone="muted" numberOfLines={1}>
                {order.customer_name || "Customer"}
                {order.delivery_distance_km !== null
                  ? ` · ${formatKm(order.delivery_distance_km)} from you`
                  : ""}
              </ZingoText>
            </ZingoFlex>
          </ZingoFlex>
        </ZingoFlex>

        <ZingoFlex direction="row" spacing={5} style={{ flexWrap: "wrap" }}>
          <MetaChip
            icon="cash-outline"
            label={`COD ${formatBdt(order.total_payable)}`}
          />
          <MetaChip
            icon="cube-outline"
            label={`${order.item_count} ${
              order.item_count === 1 ? "item" : "items"
            }`}
          />
          <MetaChip
            icon="time-outline"
            label={formatTime(order.created_at)}
          />
        </ZingoFlex>

        {itemPreview ? (
          <ZingoText variant="caption" tone="muted" numberOfLines={1}>
            {itemPreview}
            {hiddenItems > 0 ? ` +${hiddenItems} more` : ""}
          </ZingoText>
        ) : null}
      </Pressable>

      {showClaim && onClaim ? (
        <ZingoButton
          title={
            claiming
              ? "Claiming…"
              : claimDisabled
                ? "Another claim is in progress"
                : `Claim order · ${formatBdt(order.rider_cost)}`
          }
          loading={claiming}
          disabled={claiming || claimDisabled}
          accessibilityLabel={`Claim order ${order.order_number} for ${formatBdt(
            order.rider_cost,
          )}`}
          onPress={onClaim}
        />
      ) : null}
    </ZingoFlex>
  );
});

function MetaChip({
  icon,
  label,
}: {
  icon: "cash-outline" | "cube-outline" | "time-outline";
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
