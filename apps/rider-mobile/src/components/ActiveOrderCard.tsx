import { memo } from "react";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { Icon, ProgressBar } from "@/components/ui";
import {
  formatBdt,
  formatKm,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import { activeOrderStage } from "@/lib/riderFlow";
import type { RiderActiveOrder } from "@/rider/types";

/** Compact card for an accepted or in-progress single delivery order. */
export const ActiveOrderCard = memo(function ActiveOrderCard({
  order,
  onOpen,
}: {
  order: RiderActiveOrder;
  onOpen: () => void;
}) {
  const { colors } = useZingoTheme();
  const stage = activeOrderStage(order);
  const nextStop = order.pickup_stops.find((stop) => !stop.completed);

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.brand200,
        padding: 12,
        gap: 8,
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
          <ZingoBadge tone={orderStatusTone(order.status)}>
            {orderStatusLabel(order.status)}
          </ZingoBadge>
        </View>
        <ZingoText variant="caption" tone="subtle">
          {formatKm(order.distance_km)} route
        </ZingoText>
      </View>

      <View style={{ gap: 1 }}>
        <ZingoText
          variant="body"
          numberOfLines={1}
          style={{ fontWeight: "800", fontSize: 14 }}
        >
          {order.customer_name || "Customer"}
        </ZingoText>
        <ZingoText variant="caption" tone="muted" numberOfLines={1}>
          {order.delivery_address || "Drop-off address not recorded"}
        </ZingoText>
      </View>

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Meta
          icon="wallet-outline"
          label={`Earn ${formatBdt(order.rider_cost)}`}
          tone="brand"
        />
        <Meta
          icon="cash-outline"
          label={`COD ${formatBdt(order.total_payable)}`}
        />
        {!stage.pickupDone && order.items.length > 0 ? (
          <Meta
            icon="cube-outline"
            label={`${stage.collectedItems}/${order.items.length} items`}
          />
        ) : null}
      </View>

      <View style={{ gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <ZingoText variant="label" style={{ color: colors.brand700 }}>
            {stage.index + 1}. {stage.label}
          </ZingoText>
          {!stage.pickupDone && order.items.length > 0 ? (
            <ZingoText variant="caption" tone="subtle">
              {nextStop ? `Pickup · ${nextStop.label}` : `${stage.remainingItems} to collect`}
            </ZingoText>
          ) : (
            <ZingoText variant="caption" tone="subtle">
              Drop-off · {order.customer_name || "Customer"}
            </ZingoText>
          )}
        </View>
        {!stage.pickupDone && order.items.length > 0 ? (
          <ProgressBar value={stage.collectedItems} max={order.items.length} />
        ) : null}
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 6,
            borderRadius: 10,
            backgroundColor: colors.brand50,
            paddingHorizontal: 9,
            paddingVertical: 7,
          }}
        >
          <Icon name="arrow-forward-circle" size={15} color={colors.brand700} />
          <ZingoText
            variant="caption"
            numberOfLines={2}
            style={{ flex: 1, color: colors.brand800 }}
          >
            {stage.nextAction}
          </ZingoText>
        </View>
      </View>

      <ZingoButton
        title={stage.pickupDone ? "Complete delivery" : "Continue delivery"}
        variant="secondary"
        size="sm"
        accessibilityLabel={`Open ${order.order_number} ${
          stage.pickupDone ? "delivery completion" : "pickup checklist"
        }`}
        onPress={onOpen}
      />
    </View>
  );
});

function Meta({
  icon,
  label,
  tone = "default",
}: {
  icon: "wallet-outline" | "cash-outline" | "cube-outline";
  label: string;
  tone?: "brand" | "default";
}) {
  const { colors } = useZingoTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Icon
        name={icon}
        size={12}
        color={tone === "brand" ? colors.brand700 : colors.muted}
      />
      <ZingoText
        variant="caption"
        style={{
          color: tone === "brand" ? colors.brand700 : colors.muted,
          fontWeight: tone === "brand" ? "800" : "600",
          fontSize: 11.5,
        }}
      >
        {label}
      </ZingoText>
    </View>
  );
}
