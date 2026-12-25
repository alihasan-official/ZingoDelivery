import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoNotice,
  ZingoFlex,
  ZingoText,
  useIsHandset,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import {
  EmptyState,
  Icon,
  PillButton,
  ProgressBar,
  ScreenHeader,
  ScreenScroll,
  SectionTitle,
  StatTile,
  TextAction,
} from "@/components/ui";
import { RIDER_DEFAULTS } from "@/config";
import { formatBdt, timeAgo } from "@/lib/format";
import { submitPlatformFee } from "@/rider/api";
import { useRider } from "@/rider/RiderProvider";

export default function EarningsScreen() {
  const { session } = useAuth();
  const {
    mine,
    earnings,
    stats,
    refreshing,
    refresh,
    refreshSummary,
    error,
    showToast,
  } = useRider();
  const { colors } = useZingoTheme();
  const isHandset = useIsHandset();
  const router = useRouter();
  const riderId = session?.user.id ?? null;

  useFocusEffect(
    useCallback(() => {
      void refreshSummary(true);
    }, [refreshSummary]),
  );

  const [feeBusy, setFeeBusy] = useState(false);
  const [feeError, setFeeError] = useState<string | null>(null);
  const [feeSuccess, setFeeSuccess] = useState<string | null>(null);

  const cashLimit =
    mine.cash.limit > 0 ? mine.cash.limit : RIDER_DEFAULTS.cashLimitFallback;
  const pendingCash = Math.max(earnings.pending_cash, mine.cash.pending_total);
  const cashTone =
    pendingCash >= cashLimit
      ? "danger"
      : pendingCash >= cashLimit * 0.8
        ? "amber"
        : "brand";
  const recentDeliveries = earnings.recent.slice(0, 4);
  const feeDue = mine.earnings.deliveries_today * 5;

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

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader
        eyebrow="Your money"
        title="Earnings"
        subtitle="Delivery earnings & COD cash are tracked separately"
      />

      <ScreenScroll
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        contentStyle={{ paddingTop: 4, paddingBottom: 20, gap: 10 }}
      >
        {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

        <ZingoFlex
          direction="column"
          spacing={10}
          style={{
            backgroundColor: colors.brand900,
            borderRadius: 18,
            padding: isHandset ? 14 : 18,
          }}
        >
          <ZingoFlex
            direction="row"
            spacing={8}
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoText variant="eyebrow" tone="onDarkMuted">
              TODAY&apos;S EARNINGS
            </ZingoText>
            <ZingoBadge tone="warning">
              {earnings.today.count}{" "}
              {earnings.today.count === 1 ? "delivery" : "deliveries"}
            </ZingoBadge>
          </ZingoFlex>
          <ZingoText variant="title1" tone="onDark">
            {formatBdt(earnings.today.earnings)}
          </ZingoText>
          <ZingoText variant="caption" tone="onDarkMuted">
            Your delivery earnings, separate from the cash you collect from
            customers.
          </ZingoText>

          <ZingoFlex
            direction="row"
            spacing={12}
            style={{
              borderTopWidth: 1,
              borderTopColor: "rgba(255,255,255,0.12)",
              paddingTop: 10,
            }}
          >
            <Period
              label="This week"
              amount={mine.earnings.week}
              count={mine.earnings.deliveries_week}
            />
            <Period
              label="This month"
              amount={mine.earnings.month}
              count={mine.earnings.deliveries_month}
            />
          </ZingoFlex>
        </ZingoFlex>

        <ZingoFlex direction="row" spacing={8}>
          <StatTile
            label="Completed"
            value={String(stats.total_deliveries)}
            hint="all-time deliveries"
            icon="checkmark-done-outline"
          />
          <StatTile
            label="Rating"
            value={
              stats.rating_avg !== null
                ? `${stats.rating_avg.toFixed(1)} ★`
                : "New"
            }
            hint={`${stats.rating_count} ${
              stats.rating_count === 1 ? "rating" : "ratings"
            }`}
            icon="star-outline"
            tone="amber"
          />
          <StatTile
            label="Deposited"
            value={formatBdt(earnings.deposited_total)}
            hint="cash returned"
            icon="business-outline"
          />
        </ZingoFlex>

        <ZingoFlex
          direction="column"
          spacing={8}
          style={{
            backgroundColor: colors.warningBackground,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.warningBorder,
            padding: 12,
          }}
        >
          <ZingoFlex
            direction="row"
            spacing={8}
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoText
              variant="eyebrow"
              style={{ color: colors.warningForeground }}
            >
              COD CASH IN HAND
            </ZingoText>
            <ZingoBadge tone="warning">Not earnings</ZingoBadge>
          </ZingoFlex>
          <ZingoFlex
            direction="row"
            spacing={10}
            alignItems="flex-end"
            justifyContent="space-between"
          >
            <ZingoText
              variant="title1"
              style={{ color: colors.warningForeground }}
            >
              {formatBdt(pendingCash)}
            </ZingoText>
            <ZingoText
              variant="caption"
              style={{ color: colors.warningForeground }}
            >
              Limit {formatBdt(cashLimit)}
            </ZingoText>
          </ZingoFlex>
          <ProgressBar value={pendingCash} max={cashLimit} tone={cashTone} />
          <ZingoText
            variant="caption"
            style={{ color: colors.warningForeground }}
          >
            {pendingCash >= cashLimit
              ? "You reached the COD holding limit. Deposit cash with the admin team before claiming more orders."
              : `You can hold ${formatBdt(
                  Math.max(0, cashLimit - pendingCash),
                )} more customer cash. Deposit it to free your limit.`}
          </ZingoText>
          <PillButton
            label="Record a cash deposit"
            icon="arrow-up-circle-outline"
            tone="brand"
            onPress={() => router.push("/earnings/deposit")}
          />
        </ZingoFlex>

        <ZingoFlex
          direction="column"
          spacing={8}
          style={{
            backgroundColor: colors.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.line,
            padding: 12,
          }}
        >
          <SectionTitle
            title="Platform fee"
            subtitle="Submit ৳5 for every delivery completed today"
          />
          <ZingoText variant="bodySmall" tone="muted">
            {mine.earnings.deliveries_today} delivery
            {mine.earnings.deliveries_today === 1 ? "" : "ies"} today · due ৳
            {feeDue.toFixed(2)}
          </ZingoText>
          {feeError ? <ZingoNotice tone="danger">{feeError}</ZingoNotice> : null}
          {feeSuccess ? (
            <ZingoNotice tone="success">{feeSuccess}</ZingoNotice>
          ) : null}
          <ZingoButton
            title={feeBusy ? "Submitting…" : "Submit platform fee"}
            variant="secondary"
            loading={feeBusy}
            disabled={feeBusy || !riderId}
            onPress={() => void handleSubmitPlatformFee()}
          />
        </ZingoFlex>

        <ZingoFlex direction="column" spacing={8}>
          <SectionTitle
            title="Recent deliveries"
            subtitle="Latest completed deliveries and rider earnings"
            action={
              <TextAction
                label="History"
                accessibilityLabel="Open earnings history"
                onPress={() => router.push("/earnings/history")}
              />
            }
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
                borderRadius: 16,
                borderWidth: 1,
                borderColor: colors.line,
                overflow: "hidden",
              }}
            >
              {recentDeliveries.map((delivery, index) => (
                <ZingoFlex
                  key={`${delivery.order_number}:${delivery.delivered_at ?? index}`}
                  direction="row"
                  spacing={9}
                  alignItems="center"
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: colors.line,
                  }}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      backgroundColor: colors.brand50,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon
                      name="checkmark-done-outline"
                      size={16}
                      color={colors.brand700}
                    />
                  </View>
                  <ZingoFlex
                    direction="column"
                    spacing={1}
                    style={{
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    <ZingoText
                      variant="body"
                      numberOfLines={1}
                      style={{ fontWeight: "800", fontSize: 13.5 }}
                    >
                      {delivery.order_number}
                    </ZingoText>
                    <ZingoText
                      variant="caption"
                      tone="muted"
                      numberOfLines={1}
                    >
                      {delivery.collected > 0
                        ? `Collected ${formatBdt(delivery.collected)} · `
                        : ""}
                      {timeAgo(delivery.delivered_at)}
                    </ZingoText>
                  </ZingoFlex>
                  <ZingoText
                    variant="label"
                    style={{ color: colors.brand700 }}
                  >
                    +{formatBdt(delivery.earnings)}
                  </ZingoText>
                </ZingoFlex>
              ))}
            </View>
          )}
          <PillButton
            label="Delivery & deposit history"
            icon="time-outline"
            onPress={() => router.push("/earnings/history")}
          />
        </ZingoFlex>
      </ScreenScroll>
    </View>
  );
}

function Period({
  label,
  amount,
  count,
}: {
  label: string;
  amount: number;
  count: number;
}) {
  return (
    <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
      <ZingoText variant="caption" tone="onDarkMuted">
        {label}
      </ZingoText>
      <ZingoText variant="cardTitle" tone="onDark">
        {formatBdt(amount)}
      </ZingoText>
      <ZingoText variant="caption" tone="onDarkMuted">
        {count} delivered
      </ZingoText>
    </ZingoFlex>
  );
}
