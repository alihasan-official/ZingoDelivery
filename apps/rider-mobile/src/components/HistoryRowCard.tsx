import { memo } from "react";
import { Pressable, View } from "react-native";

import { ZingoBadge, ZingoFlex, ZingoText, useZingoTheme } from "@zingo/design-system/react-native";

import { Icon } from "@/components/ui";
import {
  formatBdt,
  formatDateTime,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import type { OrderStatus, RiderHistoryRow } from "@/rider/types";

/** Compact completed/cancelled order row for the Orders history tabs. */
export const HistoryRowCard = memo(function HistoryRowCard({
  row,
  onPress,
}: {
  row: RiderHistoryRow;
  onPress: () => void;
}) {
  const { colors } = useZingoTheme();
  const status: OrderStatus = row.status;
  const isCancelled = status === "cancelled";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Order ${row.order_number}, ${orderStatusLabel(
        status,
      )}. Open details.`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        minHeight: 58,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: pressed ? colors.surface2 : colors.surface,
        paddingHorizontal: 10,
        paddingVertical: 9,
      })}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          backgroundColor: isCancelled
            ? colors.dangerBackground
            : colors.brand50,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon
          name={
            isCancelled ? "close-circle-outline" : "checkmark-done-outline"
          }
          size={17}
          color={isCancelled ? colors.danger : colors.brand700}
        />
      </View>
      <ZingoFlex direction="column" spacing={1} style={{ flex: 1, minWidth: 0 }}>
        <ZingoFlex direction="row" spacing={6} alignItems="center">
          <ZingoText
            variant="eyebrow"
            tone={isCancelled ? "muted" : "brand"}
            numberOfLines={1}
          >
            {row.order_number}
          </ZingoText>
          <ZingoBadge tone={orderStatusTone(status)}>
            {orderStatusLabel(status)}
          </ZingoBadge>
        </ZingoFlex>
        <ZingoText variant="caption" tone="muted" numberOfLines={1}>
          {row.delivery_address ||
            (isCancelled ? "Cancelled order" : "Delivered order")}
        </ZingoText>
        <ZingoText variant="caption" tone="subtle" numberOfLines={1}>
          {isCancelled
            ? `Placed ${formatDateTime(row.created_at)}`
            : formatDateTime(row.delivered_at)}{" "}
          · COD {formatBdt(row.total_payable)}
        </ZingoText>
      </ZingoFlex>
      <ZingoText
        variant="label"
        style={{ color: isCancelled ? colors.muted : colors.brand700 }}
      >
        {isCancelled ? "—" : `+${formatBdt(row.rider_cost)}`}
      </ZingoText>
    </Pressable>
  );
});
