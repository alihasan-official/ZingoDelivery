import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoCard,
  ZingoInput,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import {
  EmptyState,
  Icon,
  ProgressBar,
  ScreenScroll,
  SectionTitle,
  StatTile,
} from "@/components/ui";
import { RIDER_DEFAULTS } from "@/config";
import { formatBdt, formatDateTime, timeAgo } from "@/lib/format";
import {
  loadDepositRequests,
  loadRiderHistory,
  requestCodDeposit,
  submitPlatformFee,
} from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type { CodDepositRequest, RiderHistoryRow } from "@/rider/types";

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

export default function WalletScreen() {
  const { session } = useAuth();
  const {
    mine,
    payouts,
    earnings,
    stats,
    refreshing,
    refresh,
    error,
    showToast,
  } = useRider();
  const { colors, spacing } = useZingoTheme();
  const riderId = session?.user.id ?? null;

  const [amountText, setAmountText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositSuccess, setDepositSuccess] = useState<string | null>(null);
  const [deposits, setDeposits] = useState<CodDepositRequest[]>([]);
  const [depositsError, setDepositsError] = useState<string | null>(null);
  const [feeBusy, setFeeBusy] = useState(false);
  const [feeError, setFeeError] = useState<string | null>(null);
  const [feeSuccess, setFeeSuccess] = useState<string | null>(null);
  const [history, setHistory] = useState<RiderHistoryRow[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const loadDeposits = useCallback(async () => {
    if (!riderId) {
      return;
    }
    const result = await loadDepositRequests(riderId);
    if (result.error) {
      setDepositsError(result.error);
      return;
    }
    setDepositsError(null);
    setDeposits(result.data);
  }, [riderId]);

  const loadHistory = useCallback(async () => {
    if (!riderId) {
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    const result = await loadRiderHistory(riderId, 50);
    setHistoryLoading(false);
    if (result.error) {
      setHistoryError(result.error);
      return;
    }
    setHistoryError(null);
    setHistory(result.data);
  }, [riderId]);

  useEffect(() => {
    void loadDeposits();
    void loadHistory();
  }, [loadDeposits, loadHistory]);

  const cashLimit =
    mine.cash.limit > 0 ? mine.cash.limit : RIDER_DEFAULTS.cashLimitFallback;
  const pendingCash = Math.max(earnings.pending_cash, mine.cash.pending_total);
  const pendingRequestTotal = deposits
    .filter((deposit) => deposit.status === "pending")
    .reduce((sum, deposit) => sum + deposit.amount, 0);
  const activeOrderPayouts = Array.from(payouts.active.values()).reduce(
    (sum, value) => sum + value,
    0,
  );
  const visibleHistory = showAllHistory ? history : history.slice(0, 12);
  const recentDeliveries = earnings.recent.slice(0, 8);
  const cashTone =
    pendingCash >= cashLimit
      ? "danger"
      : pendingCash >= cashLimit * 0.8
        ? "amber"
        : "brand";

  async function submitDeposit() {
    if (!riderId || depositBusy) {
      return;
    }
    const normalized = amountText.replace(/[^0-9.]/g, "");
    const amount = Number(normalized);
    if (!Number.isFinite(amount) || amount <= 0) {
      setDepositError("Enter the amount of cash you handed to the admin team.");
      return;
    }
    if (amount > pendingCash) {
      setDepositError(
        `You only hold ${formatBdt(
          pendingCash,
        )} in COD cash. Reduce the amount to match what you actually collected.`,
      );
      return;
    }
    if (pendingRequestTotal > 0 && amount + pendingRequestTotal > pendingCash) {
      setDepositError(
        `You already have ${formatBdt(
          pendingRequestTotal,
        )} waiting for admin verification. Submit at most ${formatBdt(
          Math.max(0, pendingCash - pendingRequestTotal),
        )} more to avoid a duplicate deposit.`,
      );
      return;
    }
    setDepositBusy(true);
    setDepositError(null);
    setDepositSuccess(null);
    const result = await requestCodDeposit(
      riderId,
      Math.round(amount * 100) / 100,
      noteText.trim() || null,
    );
    setDepositBusy(false);
    if (!result.ok) {
      setDepositError(result.message);
      showToast("error", result.message);
      return;
    }
    setDepositSuccess(result.message);
    showToast("success", result.message);
    setAmountText("");
    setNoteText("");
    await loadDeposits();
  }

  async function handleSubmitPlatformFee() {
    if (!riderId || feeBusy) {
      return;
    }
    setFeeBusy(true);
    setFeeError(null);
    setFeeSuccess(null);
    const result = await submitPlatformFee(riderId);
    setFeeBusy(false);
    if (!result.ok) {
      setFeeError(result.message);
      showToast("error", result.message);
      return;
    }
    setFeeSuccess(result.message);
    showToast("success", result.message);
  }

  async function handleRefresh() {
    await Promise.all([refresh(), loadDeposits(), loadHistory()]);
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void handleRefresh()}>
      <SectionTitle
        title="Wallet"
        subtitle="Earnings and customer cash are tracked separately"
      />

      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

      <View
        style={{
          backgroundColor: colors.brand900,
          borderRadius: 22,
          padding: spacing.lg,
          gap: 12,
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
          <ZingoText variant="eyebrow" tone="onDarkMuted">
            TODAY&apos;S EARNINGS
          </ZingoText>
          <ZingoBadge tone="warning">
            {earnings.today.count}{" "}
            {earnings.today.count === 1 ? "delivery" : "deliveries"}
          </ZingoBadge>
        </View>
        <ZingoText variant="title1" tone="onDark">
          {formatBdt(earnings.today.earnings)}
        </ZingoText>
        <ZingoText variant="caption" tone="onDarkMuted">
          Your delivery earnings. This is separate from the cash you collect
          from customers.
        </ZingoText>

        <View style={{ flexDirection: "row", gap: 12 }}>
          <Period label="Yesterday" period={earnings.yesterday} />
          <Period label="Last 7 days" period={earnings.last7} />
          <Period label="Last 30 days" period={earnings.last30} />
        </View>
      </View>

      <View
        style={{
          backgroundColor: colors.warningBackground,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: colors.warningBorder,
          padding: spacing.lg,
          gap: 10,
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
          <ZingoText variant="eyebrow" style={{ color: colors.warningForeground }}>
            COD CASH IN HAND
          </ZingoText>
          <ZingoBadge tone="warning">Not earnings</ZingoBadge>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <ZingoText variant="title1" style={{ color: colors.warningForeground }}>
            {formatBdt(pendingCash)}
          </ZingoText>
          <ZingoText variant="caption" style={{ color: colors.warningForeground }}>
            Limit {formatBdt(cashLimit)}
          </ZingoText>
        </View>
        <ProgressBar value={pendingCash} max={cashLimit} tone={cashTone} />
        <ZingoText variant="caption" style={{ color: colors.warningForeground }}>
          {pendingCash >= cashLimit
            ? "You reached the COD holding limit. Deposit cash with the admin team before claiming more orders."
            : `You can hold ${formatBdt(
                Math.max(0, cashLimit - pendingCash),
              )} more customer cash. Deposit it from this screen to free your limit.`}
        </ZingoText>
        {pendingRequestTotal > 0 ? (
          <ZingoText variant="caption" style={{ color: colors.warningForeground }}>
            {formatBdt(pendingRequestTotal)} is already waiting for admin
            verification.
          </ZingoText>
        ) : null}
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <StatTile
          label="Weekly earnings"
          value={formatBdt(mine.earnings.week)}
          hint={`${mine.earnings.deliveries_week} deliveries this week`}
          icon="trending-up-outline"
          tone="brand"
        />
        <StatTile
          label="Active order payouts"
          value={formatBdt(activeOrderPayouts)}
          hint={`${mine.active.length} active ${
            mine.active.length === 1 ? "order" : "orders"
          }`}
          icon="hourglass-outline"
        />
        <StatTile
          label="Rider rating"
          value={
            stats.rating_avg !== null ? `${stats.rating_avg.toFixed(1)} ★` : "New"
          }
          hint={`${stats.rating_count} ${
            stats.rating_count === 1 ? "rating" : "ratings"
          } · ${stats.total_deliveries} total deliveries`}
          icon="star-outline"
          tone="amber"
        />
        <StatTile
          label="Deposited total"
          value={formatBdt(earnings.deposited_total)}
          hint="Cash handed back to admin"
          icon="business-outline"
        />
      </View>

      <ZingoCard style={{ gap: 10 }}>
        <SectionTitle
          title="Record a cash deposit"
          subtitle="Hand COD cash to admin, then record it here for verification"
        />

        <ZingoInput
          label="Amount deposited (৳)"
          placeholder="0"
          keyboardType="decimal-pad"
          value={amountText}
          onChangeText={(text: string) => {
            setAmountText(text);
            setDepositError(null);
            setDepositSuccess(null);
          }}
          helper={
            pendingCash > 0
              ? `Pending cash with you: ${formatBdt(pendingCash)}`
              : undefined
          }
        />

        {pendingCash > 0 && !amountText ? (
          <ZingoButton
            title={`Use full pending amount (${formatBdt(pendingCash)})`}
            variant="ghost"
            size="sm"
            onPress={() => setAmountText(String(pendingCash))}
          />
        ) : null}

        <ZingoInput
          label="Note for admin (optional)"
          placeholder="e.g. Handed over at Zingo origin, ref #123"
          value={noteText}
          onChangeText={setNoteText}
          maxLength={300}
          multiline
          numberOfLines={2}
          style={{ minHeight: 70, textAlignVertical: "top" }}
        />

        {depositError ? (
          <ZingoNotice tone="danger">{depositError}</ZingoNotice>
        ) : null}
        {depositSuccess ? (
          <ZingoNotice tone="success">{depositSuccess}</ZingoNotice>
        ) : null}

        <ZingoButton
          title={depositBusy ? "Sending request…" : "Send deposit request"}
          loading={depositBusy}
          disabled={depositBusy || !amountText.trim() || pendingCash <= 0}
          onPress={() => void submitDeposit()}
        />

        <ZingoText variant="caption" tone="muted">
          Deposits are verified by the admin team before your COD ledger is
          reconciled. The server remains the source of truth for every balance.
        </ZingoText>

        {depositsError ? (
          <ZingoNotice tone="danger">{depositsError}</ZingoNotice>
        ) : null}

        {deposits.length > 0 ? (
          <View style={{ gap: 8 }}>
            <ZingoText variant="label" tone="muted">
              YOUR DEPOSIT REQUESTS
            </ZingoText>
            {deposits.map((deposit) => (
              <View
                key={deposit.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  borderRadius: 12,
                  backgroundColor: colors.surface2,
                  paddingHorizontal: 11,
                  paddingVertical: 9,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <ZingoText variant="body" style={{ fontWeight: "800" }}>
                    {formatBdt(deposit.amount)}
                  </ZingoText>
                  <ZingoText variant="caption" tone="muted">
                    {formatDateTime(deposit.created_at)}
                    {deposit.note ? ` · ${deposit.note}` : ""}
                  </ZingoText>
                </View>
                <ZingoBadge tone={depositStatusTone(deposit.status)}>
                  {deposit.status === "approved"
                    ? "Verified"
                    : deposit.status === "rejected"
                      ? "Rejected"
                      : "Pending"}
                </ZingoBadge>
              </View>
            ))}
          </View>
        ) : null}
      </ZingoCard>

      <ZingoCard style={{ gap: 10 }}>
        <SectionTitle
          title="Platform fee"
          subtitle="Submit ৳5 for every delivery completed today"
        />
        <ZingoText variant="caption" tone="muted">
          {mine.earnings.deliveries_today} delivery
          {mine.earnings.deliveries_today === 1 ? "" : "ies"} today · due ৳
          {(mine.earnings.deliveries_today * 5).toFixed(2)}
        </ZingoText>
        {feeError ? <ZingoNotice tone="danger">{feeError}</ZingoNotice> : null}
        {feeSuccess ? (
          <ZingoNotice tone="success">{feeSuccess}</ZingoNotice>
        ) : null}
        <ZingoButton
          title={feeBusy ? "Submitting…" : "Submit platform fee"}
          loading={feeBusy}
          disabled={feeBusy || !riderId}
          onPress={() => void handleSubmitPlatformFee()}
        />
      </ZingoCard>

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Recently delivered"
          subtitle="Latest earnings from your completed deliveries"
        />
        {recentDeliveries.length === 0 ? (
          <EmptyState
            icon="receipt-outline"
            title="No deliveries yet"
            body="Your completed deliveries and their rider earnings will show here."
          />
        ) : (
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.line,
              overflow: "hidden",
            }}
          >
            {recentDeliveries.map((delivery, index) => (
              <View
                key={`${delivery.order_number}:${delivery.delivered_at ?? index}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingHorizontal: spacing.md,
                  paddingVertical: 11,
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: colors.line,
                }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: colors.brand50,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon
                    name="checkmark-done-outline"
                    size={17}
                    color={colors.brand700}
                  />
                </View>
                <View style={{ flex: 1, gap: 1 }}>
                  <ZingoText variant="body" style={{ fontWeight: "800" }}>
                    {delivery.order_number}
                  </ZingoText>
                  <ZingoText variant="caption" tone="muted">
                    {delivery.collected > 0
                      ? `Collected ${formatBdt(delivery.collected)} · `
                      : ""}
                    {timeAgo(delivery.delivered_at)}
                  </ZingoText>
                </View>
                <ZingoText variant="label" style={{ color: colors.brand700 }}>
                  +{formatBdt(delivery.earnings)}
                </ZingoText>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle
          title="Delivery history"
          subtitle="Delivered orders assigned to your rider account"
        />
        {historyError ? (
          <ZingoNotice tone="danger">{historyError}</ZingoNotice>
        ) : null}
        {historyLoading && history.length === 0 ? (
          <ZingoText variant="caption" tone="muted">
            Loading delivery history…
          </ZingoText>
        ) : history.length === 0 ? (
          <EmptyState
            icon="archive-outline"
            title="History is empty"
            body="Once you complete deliveries on Zingo, the last 50 will be listed here with payout and drop-off details."
          />
        ) : (
          <View
            style={{
              backgroundColor: colors.surface,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.line,
              overflow: "hidden",
            }}
          >
            {visibleHistory.map((row, index) => (
              <View
                key={row.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingHorizontal: spacing.md,
                  paddingVertical: 11,
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: colors.line,
                }}
              >
                <View style={{ flex: 1, gap: 1 }}>
                  <ZingoText variant="body" style={{ fontWeight: "800" }}>
                    {row.order_number}
                  </ZingoText>
                  <ZingoText variant="caption" tone="muted" numberOfLines={1}>
                    {row.delivery_address || "Delivered"}
                  </ZingoText>
                  <ZingoText variant="caption" tone="subtle">
                    {formatDateTime(row.delivered_at)} · COD{" "}
                    {formatBdt(row.total_payable)}
                  </ZingoText>
                </View>
                <ZingoText variant="label" style={{ color: colors.brand700 }}>
                  +{formatBdt(row.rider_cost)}
                </ZingoText>
              </View>
            ))}
            {history.length > 12 ? (
              <View style={{ padding: spacing.md }}>
                <ZingoButton
                  title={
                    showAllHistory
                      ? "Show fewer"
                      : `Show all ${history.length} deliveries`
                  }
                  variant="secondary"
                  size="sm"
                  onPress={() => setShowAllHistory((value) => !value)}
                />
              </View>
            ) : null}
          </View>
        )}
      </View>
    </ScreenScroll>
  );
}

function Period({
  label,
  period,
}: {
  label: string;
  period: { count: number; earnings: number };
}) {
  return (
    <View style={{ flex: 1, gap: 1 }}>
      <ZingoText variant="caption" tone="onDarkMuted">
        {label}
      </ZingoText>
      <ZingoText variant="cardTitle" tone="onDark">
        {formatBdt(period.earnings)}
      </ZingoText>
      <ZingoText variant="caption" tone="onDarkMuted">
        {period.count} delivered
      </ZingoText>
    </View>
  );
}
