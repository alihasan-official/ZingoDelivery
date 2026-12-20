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
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import type { OrderWithDistance } from "@/rider/types";

/** Compact nearby pool offer card shown on Orders, Home and the offer sheet. */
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
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: compact ? 14 : 16,
        borderWidth: fresh ? 2 : 1,
        borderColor: fresh ? colors.brand500 : colors.line,
        padding: compact ? 10 : 12,
        gap: compact ? 6 : 8,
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
        style={{ gap: compact ? 6 : 8 }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              flexShrink: 1,
            }}
          >
            <ZingoText variant="eyebrow" tone="brand" numberOfLines={1}>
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
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <ZingoText variant="caption" tone="muted">
              You earn
            </ZingoText>
            <ZingoText
              variant="price"
              numberOfLines={1}
              style={{
                fontSize: compact ? 18 : 20,
                lineHeight: compact ? 22 : 24,
                color: colors.brand800,
              }}
            >
              {formatBdt(order.rider_cost)}
            </ZingoText>
          </View>
          <View style={{ alignItems: "flex-end", gap: 2 }}>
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
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                }}
              >
                <Icon name="navigate" size={11} color={colors.brand700} />
                <ZingoText variant="caption" style={{ color: colors.brand700 }}>
                  {formatKm(order.nearest_distance_km)} away
                </ZingoText>
              </View>
            ) : null}
            <ZingoText variant="caption" tone="subtle" numberOfLines={1}>
              {order.zone_name}
            </ZingoText>
          </View>
        </View>

        <View style={{ gap: 5 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 7,
            }}
          >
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
            <View style={{ flex: 1, gap: 0 }}>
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
            </View>
          </View>

          <View
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}
          >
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
            <View style={{ flex: 1, gap: 0 }}>
              <ZingoText
                variant="bodySmall"
                numberOfLines={compact ? 1 : 2}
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
            </View>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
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
        </View>

        {itemPreview && !compact ? (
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
        paddingHorizontal: 7,
        paddingVertical: 3,
      }}
    >
      <Icon name={icon} size={11} color={colors.muted} />
      <ZingoText variant="caption" tone="muted" style={{ fontSize: 10.5 }}>
        {label}
      </ZingoText>
    </View>
  );
}
