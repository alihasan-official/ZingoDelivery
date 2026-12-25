import { memo } from "react";
import {
  ZingoBadge,
  ZingoButton,
  ZingoFlex,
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
    <ZingoFlex
      direction="column"
      spacing={8}
      style={{
        backgroundColor: colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.brand200,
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
          <ZingoText variant="eyebrow" tone="brand" numberOfLines={1}>
            {order.order_number}
          </ZingoText>
          <ZingoBadge tone={orderStatusTone(order.status)}>
            {orderStatusLabel(order.status)}
          </ZingoBadge>
        </ZingoFlex>
        <ZingoText variant="caption" tone="subtle">
          {formatKm(order.distance_km)} route
        </ZingoText>
      </ZingoFlex>

      <ZingoFlex direction="column" spacing={1}>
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
      </ZingoFlex>

      <ZingoFlex
        direction="row"
        spacing={8}
        alignItems="center"
        style={{ flexWrap: "wrap" }}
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
      </ZingoFlex>

      <ZingoFlex direction="column" spacing={4}>
        <ZingoFlex
          direction="row"
          spacing={8}
          alignItems="center"
          justifyContent="space-between"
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
        </ZingoFlex>
        {!stage.pickupDone && order.items.length > 0 ? (
          <ProgressBar value={stage.collectedItems} max={order.items.length} />
        ) : null}
        <ZingoFlex
          direction="row"
          spacing={6}
          alignItems="flex-start"
          style={{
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
        </ZingoFlex>
      </ZingoFlex>

      <ZingoButton
        title={stage.pickupDone ? "Complete delivery" : "Continue delivery"}
        variant="secondary"
        size="sm"
        accessibilityLabel={`Open ${order.order_number} ${
          stage.pickupDone ? "delivery completion" : "pickup checklist"
        }`}
        onPress={onOpen}
      />
    </ZingoFlex>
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
    <ZingoFlex direction="row" spacing={4} alignItems="center">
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
    </ZingoFlex>
  );
}
