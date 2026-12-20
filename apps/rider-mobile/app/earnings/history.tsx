import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useRouter } from "expo-router";

import {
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
import { loadDepositRequests, loadRiderOrderHistory } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type { CodDepositRequest, RiderHistoryRow } from "@/rider/types";

type HistoryFilter = "all" | "delivered" | "cancelled" | "deposits";

function depositStatusTone(
  status: CodDepositRequest["status"],
): "warning" | "success" | "danger" {
  if (status === "approved") {
    return "success";
  }
  if (status === "rejected") {
    return "danger";
  }
  return "warning";
}

function depositStatusLabel(status: CodDepositRequest["status"]): string {
  if (status === "approved") {
    return "Verified";
  }
  if (status === "rejected") {
    return "Rejected";
  }
  return "Pending";
}

export default function EarningsHistoryScreen() {
  const { session } = useAuth();
  const { refreshing, refresh } = useRider();
  const { colors } = useZingoTheme();
  const router = useRouter();
  const riderId = session?.user.id ?? null;

  const [rows, setRows] = useState<RiderHistoryRow[]>([]);
  const [deposits, setDeposits] = useState<CodDepositRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>("all");

  const load = useCallback(async () => {
    if (!riderId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [result, depositResult] = await Promise.all([
      loadRiderOrderHistory(riderId, 100),
      loadDepositRequests(riderId),
    ]);
    setLoading(false);
    setError(result.error);
    if (!result.error) {
      setRows(result.data);
    }
    setDepositError(depositResult.error);
    if (!depositResult.error) {
      setDeposits(depositResult.data);
    }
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
  const showingDeposits = filter === "deposits";

  return (
    <ScreenScroll
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      contentStyle={{ gap: 10 }}
    >
      <View style={{ flexDirection: "row", gap: 8 }}>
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
      </View>

      <ZingoText variant="caption" tone="subtle">
        {showingDeposits
          ? `${deposits.length} most recent COD cash deposit ${
              deposits.length === 1 ? "request" : "requests"
            }.`
          : `Totals are calculated from the ${rows.length} most recent completed and cancelled orders linked to your rider account.`}
      </ZingoText>

      {showingDeposits
        ? depositError
          ? <ZingoNotice tone="danger">{depositError}</ZingoNotice>
          : null
        : error
          ? <ZingoNotice tone="danger">{error}</ZingoNotice>
          : null}

      <ChipTabs<HistoryFilter>
        options={[
          { value: "all", label: "All", count: rows.length },
          { value: "delivered", label: "Delivered", count: delivered.length },
          { value: "cancelled", label: "Cancelled", count: cancelled.length },
          { value: "deposits", label: "Deposits", count: deposits.length },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {loading && rows.length === 0 && deposits.length === 0 ? (
        <ListSkeleton count={3} />
      ) : showingDeposits ? (
        depositError && deposits.length === 0 ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="Could not load deposits"
            body={depositError}
            action={
              <ZingoButton
                title="Try again"
                variant="secondary"
                onPress={() => void load()}
              />
            }
          />
        ) : deposits.length === 0 ? (
          <EmptyState
            icon="business-outline"
            title="No deposit requests yet"
            body="Once you hand COD cash to the admin team and record it here, each request and its verification status will be listed."
            action={
              <ZingoButton
                title="Record a cash deposit"
                variant="secondary"
                onPress={() => router.push("/earnings/deposit")}
              />
            }
          />
        ) : (
          <View style={{ gap: 8 }}>
            {deposits.map((deposit) => (
              <View
                key={deposit.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  minHeight: 54,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: colors.surface,
                  paddingHorizontal: 10,
                  paddingVertical: 9,
                }}
              >
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    backgroundColor: "#FFFBEB",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="arrow-up-circle-outline" size={17} color="#B45309" />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <ZingoText variant="body" style={{ fontWeight: "800", fontSize: 14 }}>
                    {formatBdt(deposit.amount)}
                  </ZingoText>
                  <ZingoText variant="caption" tone="muted" numberOfLines={2}>
                    {formatDateTime(deposit.created_at)}
                    {deposit.note ? ` · ${deposit.note}` : ""}
                  </ZingoText>
                </View>
                <ZingoBadge tone={depositStatusTone(deposit.status)}>
                  {depositStatusLabel(deposit.status)}
                </ZingoBadge>
              </View>
            ))}
          </View>
        )
      ) : loading && rows.length === 0 ? (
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
        <View style={{ gap: 8 }}>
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
        </View>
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
        minHeight: 58,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: pressed ? colors.surface2 : colors.surface,
        paddingHorizontal: 10,
        paddingVertical: 8,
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
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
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
        </View>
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
      </View>
      <ZingoText
        variant="label"
        style={{ color: isCancelled ? colors.muted : colors.brand700 }}
      >
        {isCancelled ? "—" : `+${formatBdt(row.rider_cost)}`}
      </ZingoText>
    </Pressable>
  );
}
