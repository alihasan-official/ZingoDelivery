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

/** Nearby pool offer card shown on the Available tab and offer sheet. */
export function OrderCard({
  order,
  fresh = false,
  onOpen,
  onClaim,
  claiming = false,
  showClaim = true,
  compact = false,
}: {
  order: OrderWithDistance;
  fresh?: boolean;
  onOpen?: () => void;
  onClaim?: () => void;
  claiming?: boolean;
  showClaim?: boolean;
  compact?: boolean;
}) {
  const { colors, spacing } = useZingoTheme();
  const pickupCount = order.pickup_stops.length;
  const itemPreview = order.items
    .slice(0, compact ? 2 : 3)
    .map((item) => `${item.name} ×${item.quantity}`)
    .join(", ");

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
      <Pressable
        accessibilityRole={onOpen ? "button" : undefined}
        accessibilityLabel={`Order ${order.order_number}`}
        disabled={!onOpen}
        onPress={onOpen}
        style={{ gap: 8 }}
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
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <ZingoText variant="title2" style={{ color: colors.brand800 }}>
              {formatBdt(order.rider_cost)}
            </ZingoText>
            <ZingoText variant="caption" tone="muted">
              Rider earning · {thisOrderSummary(order.item_count)}
            </ZingoText>
          </View>
          <View style={{ alignItems: "flex-end", gap: 3 }}>
            {order.nearest_distance_km !== null ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Icon name="navigate-outline" size={13} color={colors.brand700} />
                <ZingoText variant="label" style={{ color: colors.brand700 }}>
                  {formatKm(order.nearest_distance_km)} away
                </ZingoText>
              </View>
            ) : null}
            <ZingoText variant="caption" tone="subtle">
              {order.zone_name}
            </ZingoText>
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}>
            <Icon name="storefront-outline" size={15} color={colors.muted} />
            <View style={{ flex: 1, gap: 1 }}>
              <ZingoText variant="bodySmall" style={{ fontWeight: "700" }}>
                {pickupCount > 0
                  ? `${pickupCount} pickup ${pickupCount === 1 ? "stop" : "stops"}`
                  : "Pickup stop (see order note)"}
                {order.pickup_distance_km !== null
                  ? ` · ${formatKm(order.pickup_distance_km)}`
                  : ""}
              </ZingoText>
              {pickupCount > 0 ? (
                <ZingoText variant="caption" tone="muted" numberOfLines={1}>
                  {order.pickup_stops.map((stop) => stop.label).join(" → ")}
                </ZingoText>
              ) : null}
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}>
            <Icon name="location-outline" size={15} color={colors.muted} />
            <View style={{ flex: 1, gap: 1 }}>
              <ZingoText variant="bodySmall" numberOfLines={compact ? 1 : 2}>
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

        {itemPreview ? (
          <View
            style={{
              borderRadius: 10,
              backgroundColor: colors.surface2,
              paddingHorizontal: 10,
              paddingVertical: 7,
            }}
          >
            <ZingoText variant="caption" tone="muted" numberOfLines={2}>
              {itemPreview}
              {order.items.length > (compact ? 2 : 3) ? "…" : ""}
            </ZingoText>
          </View>
        ) : null}

        {!compact ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <ZingoText variant="caption" tone="subtle">
              {orderStatusHint(order.status)} · placed {formatTime(order.created_at)}
            </ZingoText>
            <ZingoText variant="caption" tone="muted">
              Collect {formatBdt(order.total_payable)}
            </ZingoText>
          </View>
        ) : null}
      </Pressable>

      {showClaim && onClaim ? (
        <ZingoButton
          title={claiming ? "Claiming…" : "Claim delivery"}
          loading={claiming}
          disabled={claiming}
          onPress={onClaim}
        />
      ) : null}
    </View>
  );
}

function thisOrderSummary(itemCount: number): string {
  if (itemCount <= 0) {
    return "items to collect";
  }
  return itemCount === 1 ? "1 item" : `${itemCount} items`;
}
