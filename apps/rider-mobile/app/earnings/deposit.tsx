import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoInput,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import {
  Card,
  EmptyState,
  ListSkeleton,
  ScreenScroll,
  SectionTitle,
  StatTile,
  StickyFooter,
} from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { RIDER_DEFAULTS } from "@/config";
import { formatBdt, formatDateTime } from "@/lib/format";
import { loadDepositRequests, requestCodDeposit } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";
import type { CodDepositRequest } from "@/rider/types";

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

export default function DepositScreen() {
  const { session } = useAuth();
  const { mine, earnings, refreshing, refresh, showToast } = useRider();
  const { colors } = useZingoTheme();
  const riderId = session?.user.id ?? null;

  const [amountText, setAmountText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositSuccess, setDepositSuccess] = useState<string | null>(null);
  const [deposits, setDeposits] = useState<CodDepositRequest[]>([]);
  const [depositsLoading, setDepositsLoading] = useState(true);
  const [depositsError, setDepositsError] = useState<string | null>(null);

  const loadDeposits = useCallback(async () => {
    if (!riderId) {
      setDepositsLoading(false);
      return;
    }
    setDepositsLoading(true);
    const result = await loadDepositRequests(riderId);
    setDepositsLoading(false);
    if (result.error) {
      setDepositsError(result.error);
      return;
    }
    setDepositsError(null);
    setDeposits(result.data);
  }, [riderId]);

  useEffect(() => {
    void loadDeposits();
  }, [loadDeposits]);

  const cashLimit =
    mine.cash.limit > 0 ? mine.cash.limit : RIDER_DEFAULTS.cashLimitFallback;
  const pendingCash = Math.max(earnings.pending_cash, mine.cash.pending_total);
  const pendingRequestTotal = deposits
    .filter((deposit) => deposit.status === "pending")
    .reduce((sum, deposit) => sum + deposit.amount, 0);
  const maxNewDeposit = Math.max(0, pendingCash - pendingRequestTotal);
  const submitDisabled = Boolean(depositBusy || !amountText.trim() || pendingCash <= 0);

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
          maxNewDeposit,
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

  async function handleRefresh() {
    await Promise.all([refresh(), loadDeposits()]);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScreenScroll
        refreshing={refreshing}
        onRefresh={() => void handleRefresh()}
        contentStyle={{ paddingBottom: 16, gap: 10 }}
      >
      <View style={{ flexDirection: "row", gap: 8 }}>
        <StatTile
          label="COD cash in hand"
          value={formatBdt(pendingCash)}
          hint={`Limit ${formatBdt(cashLimit)}`}
          icon="cash-outline"
          tone="amber"
        />
        <StatTile
          label="Awaiting admin"
          value={formatBdt(pendingRequestTotal)}
          hint={`${deposits.filter((d) => d.status === "pending").length} pending`}
          icon="hourglass-outline"
        />
      </View>

      <Card tone="amber" style={{ gap: 4 }}>
        <ZingoText variant="eyebrow" style={{ color: "#92400E" }}>
          HOW DEPOSITS WORK
        </ZingoText>
        <ZingoText variant="caption" style={{ color: "#92400E" }}>
          Hand COD cash to the admin team, then record the exact amount here.
          Your COD ledger updates only after the admin verifies the request.
        </ZingoText>
      </Card>

      <Card style={{ gap: 10 }}>
        <SectionTitle
          title="Record a cash deposit"
          subtitle="Amount handed over for verification"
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
              : "You have no COD cash to deposit right now."
          }
        />

        {pendingCash > 0 && !amountText ? (
          <ZingoButton
            title={`Use full pending amount (${formatBdt(pendingCash)})`}
            variant="ghost"
            size="sm"
            onPress={() => {
              setAmountText(String(pendingCash));
              setDepositError(null);
              setDepositSuccess(null);
            }}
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

        {pendingRequestTotal > 0 ? (
          <ZingoNotice tone="info">
            {formatBdt(pendingRequestTotal)} is already waiting for admin
            verification. You can submit up to {formatBdt(maxNewDeposit)} more.
          </ZingoNotice>
        ) : null}

        {depositError ? (
          <ZingoNotice tone="danger">{depositError}</ZingoNotice>
        ) : null}
        {depositSuccess ? (
          <ZingoNotice tone="success">{depositSuccess}</ZingoNotice>
        ) : null}

        <ZingoText variant="caption" tone="subtle">
          Deposits are verified by the admin team before your COD ledger is
          reconciled. The server remains the source of truth for every balance.
        </ZingoText>
      </Card>

      <SectionTitle
        title="Your deposit requests"
        subtitle={
          deposits.length > 0
            ? `${deposits.length} ${
                deposits.length === 1 ? "request" : "requests"
              } recorded`
            : "Requests you submit appear here"
        }
      />

      {depositsError ? (
        <ZingoNotice tone="danger">{depositsError}</ZingoNotice>
      ) : null}

      {depositsLoading && deposits.length === 0 ? (
        <ListSkeleton count={2} />
      ) : deposits.length === 0 ? (
        <EmptyState
          icon="business-outline"
          title="No deposit requests yet"
          body="Once you hand cash to the admin team and record it here, each request and its verification status will be listed."
        />
      ) : (
        <Card style={{ gap: 0, padding: 0 }}>
          {deposits.map((deposit, index) => (
            <View
              key={deposit.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: colors.line,
              }}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <ZingoText variant="body" style={{ fontWeight: "800" }}>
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
        </Card>
      )}
      </ScreenScroll>
      <StickyFooter
        hint={
          pendingCash <= 0
            ? "No COD cash is currently held, so no deposit is needed."
            : `Enter the amount you handed to the admin team (up to ${formatBdt(pendingCash)}).`
        }
      >
        <ZingoButton
          title={depositBusy ? "Sending request…" : "Send deposit request"}
          loading={depositBusy}
          disabled={submitDisabled}
          onPress={() => void submitDeposit()}
        />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}
