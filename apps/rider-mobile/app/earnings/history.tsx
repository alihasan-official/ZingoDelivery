import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoFlex,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useRouter } from "expo-router";

import {
  Card,
  ChipTabs,
  EmptyState,
  Icon,
  ListSkeleton,
  ScreenScroll,
  StatTile,
} from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import {
  formatBdt,
  formatDateTime,
  orderStatusLabel,
  orderStatusTone,
} from "@/lib/format";
import { loadRiderOrderHistory } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type { RiderHistoryRow } from "@/rider/types";

type HistoryFilter = "all" | "delivered" | "cancelled";

export default function EarningsHistoryScreen() {
  const { session } = useAuth();
  const { refreshing, refresh } = useRider();
  const { colors } = useZingoTheme();
  const router = useRouter();
  const riderId = session?.user.id ?? null;

  const [rows, setRows] = useState<RiderHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>("all");

  const load = useCallback(async () => {
    if (!riderId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const result = await loadRiderOrderHistory(riderId, 100);
    setLoading(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setError(null);
    setRows(result.data);
  }, [riderId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRefresh() {
    await Promise.all([refresh(), load()]);
  }

  const delivered = useMemo(
    () => rows.filter((row) => row.status === "delivered"),
    [rows],
  );
  const cancelled = useMemo(
    () => rows.filter((row) => row.status === "cancelled"),
    [rows],
  );
  const deliveredEarnings = useMemo(
    () => delivered.reduce((sum, row) => sum + row.rider_cost, 0),
    [delivered],
  );
  const codCollected = useMemo(
    () => delivered.reduce((sum, row) => sum + row.total_payable, 0),
    [delivered],
  );
  const visible =
    filter === "delivered"
      ? delivered
      : filter === "cancelled"
        ? cancelled
        : rows;

  return (
    <ScreenScroll
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      contentStyle={{ paddingBottom: 32, gap: 10 }}
    >
      <ZingoFlex direction="row" spacing={8}>
        <StatTile
          label="Delivered payout"
          value={formatBdt(deliveredEarnings)}
          hint={`${delivered.length} ${
            delivered.length === 1 ? "delivery" : "deliveries"
          }`}
          icon="wallet-outline"
          tone="brand"
        />
        <StatTile
          label="COD collected"
          value={formatBdt(codCollected)}
          hint="on delivered orders"
          icon="cash-outline"
          tone="amber"
        />
      </ZingoFlex>

      <ZingoText variant="caption" tone="subtle">
        Totals are calculated from the {rows.length} most recent completed and
        cancelled orders linked to your rider account.
      </ZingoText>

      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

      <ChipTabs<HistoryFilter>
        options={[
          { value: "all", label: "All", count: rows.length },
          { value: "delivered", label: "Delivered", count: delivered.length },
          { value: "cancelled", label: "Cancelled", count: cancelled.length },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {loading && rows.length === 0 ? (
        <ListSkeleton count={3} />
      ) : error && rows.length === 0 ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Could not load history"
          body={error}
          action={
            <ZingoButton
              title="Try again"
              variant="secondary"
              onPress={() => void load()}
            />
          }
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={filter === "cancelled" ? "close-circle-outline" : "receipt-outline"}
          title={
            filter === "cancelled"
              ? "No cancelled orders"
              : filter === "delivered"
                ? "No delivered orders yet"
                : "History is empty"
          }
          body={
            filter === "cancelled"
              ? "Cancelled deliveries linked to your rider account are listed here for reference."
              : "Completed deliveries and their rider earnings appear here after you finish a delivery."
          }
        />
      ) : (
        <ZingoFlex direction="column" spacing={8}>
          {visible.map((row) => (
            <HistoryCard
              key={row.id}
              row={row}
              onPress={() =>
                router.push({
                  pathname: "/orders/[id]",
                  params: { id: row.id },
                })
              }
            />
          ))}
        </ZingoFlex>
      )}
    </ScreenScroll>
  );
}

function HistoryCard({
  row,
  onPress,
}: {
  row: RiderHistoryRow;
  onPress: () => void;
}) {
  const { colors } = useZingoTheme();
  const isCancelled = row.status === "cancelled";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Order ${row.order_number}, ${orderStatusLabel(
        row.status,
      )}. Open details.`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 62,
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
          name={isCancelled ? "close-circle-outline" : "checkmark-done-outline"}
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
          <ZingoBadge tone={orderStatusTone(row.status)}>
            {orderStatusLabel(row.status)}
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
}
