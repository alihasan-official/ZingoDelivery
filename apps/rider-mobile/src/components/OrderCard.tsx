import { Pressable, View } from "react-native";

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
  formatTime,
  orderStatusHint,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import type { OrderWithDistance } from "@/rider/types";

/** Nearby pool offer card shown on the Orders tab and offer sheet. */
export function OrderCard({
  order,
  fresh = false,
  onOpen,
  onClaim,
  claiming = false,
  claimDisabled = false,
  showClaim = true,
  compact = false,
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
  const { colors, spacing } = useZingoTheme();
  const pickupCount = order.pickup_stops.length;
  const itemPreview = order.items
    .slice(0, compact ? 2 : 3)
    .map((item) => `${item.name} ×${item.quantity}`)
    .join(", ");
  const hiddenItems = order.items.length - (compact ? 2 : 3);
  const pickupLabel =
    pickupCount > 0
      ? `${pickupCount} pickup ${pickupCount === 1 ? "stop" : "stops"}`
      : "Pickup stop";
  const pickupNames = order.pickup_stops
    .map((stop) => stop.label)
    .filter(Boolean)
    .join(" → ");

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 20,
        borderWidth: fresh ? 2 : 1,
        borderColor: fresh ? colors.brand500 : colors.line,
        padding: spacing.md,
        gap: 12,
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
        style={{ gap: 10 }}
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
            {fresh ? <ZingoBadge tone="warning">New</ZingoBadge> : null}
          </View>
          <ZingoBadge tone={orderStatusTone(order.status)}>
            {orderStatusLabel(order.status)}
          </ZingoBadge>
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <ZingoText variant="caption" tone="muted">
              You earn
            </ZingoText>
            <ZingoText variant="title1" style={{ color: colors.brand800 }}>
              {formatBdt(order.rider_cost)}
            </ZingoText>
          </View>
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            {order.nearest_distance_km !== null ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  borderRadius: 999,
                  backgroundColor: colors.brand50,
                  borderWidth: 1,
                  borderColor: colors.brand200,
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                }}
              >
                <Icon name="navigate" size={12} color={colors.brand700} />
                <ZingoText variant="caption" style={{ color: colors.brand700 }}>
                  {formatKm(order.nearest_distance_km)} away
                </ZingoText>
              </View>
            ) : null}
            <ZingoText variant="caption" tone="subtle">
              {order.zone_name}
            </ZingoText>
          </View>
        </View>

        <View
          style={{
            borderRadius: 14,
            backgroundColor: colors.surface2,
            paddingHorizontal: 10,
            paddingVertical: 9,
            gap: 7,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: "#FEF3C7",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="storefront" size={12} color="#B45309" />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <ZingoText variant="bodySmall" style={{ fontWeight: "800" }}>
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
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 8, paddingLeft: 10 }}>
            <View
              style={{ width: 2, backgroundColor: colors.line, borderRadius: 2 }}
            />
          </View>

          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: colors.dangerBackground,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="location" size={12} color={colors.danger} />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <ZingoText variant="bodySmall" numberOfLines={2}>
                {order.delivery_address || "Drop-off pin shared after claim"}
              </ZingoText>
              <ZingoText variant="caption" tone="muted">
                {order.customer_name || "Customer"}
                {order.delivery_distance_km !== null
                  ? ` · ${formatKm(order.delivery_distance_km)} from you`
                  : ""}
              </ZingoText>
            </View>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <MetaChip
            icon="cash-outline"
            label={`Collect ${formatBdt(order.total_payable)}`}
          />
          <MetaChip
            icon="cube-outline"
            label={`${order.item_count} ${
              order.item_count === 1 ? "item" : "items"
            }`}
          />
          {!compact ? (
            <MetaChip
              icon="time-outline"
              label={`Placed ${formatTime(order.created_at)}`}
            />
          ) : null}
        </View>

        {itemPreview ? (
          <ZingoText variant="caption" tone="muted" numberOfLines={2}>
            {itemPreview}
            {hiddenItems > 0 ? ` +${hiddenItems} more` : ""}
          </ZingoText>
        ) : null}

        {!compact ? (
          <ZingoText variant="caption" tone="subtle">
            {orderStatusHint(order.status)}
            {onOpen ? " · Tap for full details" : ""}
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
    </View>
  );
}

function MetaChip({
  icon,
  label,
}: {
  icon: "cash-outline" | "cube-outline" | "time-outline";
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
        borderWidth: 1,
        borderColor: colors.line,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      <Icon name={icon} size={12} color={colors.muted} />
      <ZingoText variant="caption" tone="muted">
        {label}
      </ZingoText>
    </View>
  );
}
