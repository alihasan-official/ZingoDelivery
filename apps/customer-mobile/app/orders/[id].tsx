import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import {
  DH_ORDER_STATUS_LABELS,
  isDhOrderStatus,
  type DhOrderStatus,
} from "@zingodelivery/domain";
import {
  ZingoButton,
  ZingoCard,
  ZingoInput,
  ZingoLoading,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoSheet,
  ZingoScreen,
  ZingoText,
  useIsTablet,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import {
  IonIcon,
  ListIcon,
  StatusBadge,
  type CustomerIconName,
} from "@/components/customer-ui";
import {
  cancelOrder,
  loadOrderDetail,
  submitFeedback,
  type OrderDetailBundle,
} from "@/customer/api";
import type { DhOrderRow } from "@/customer/types";
import { errorMessage } from "@/lib/errors";
import {
  canCustomerCancel,
  formatBdtDecimal,
  formatDateTime,
  formatTime,
  isActiveStatus,
  statusLabel,
  statusTone,
} from "@/lib/format";

const STEPS: ReadonlyArray<{
  status: Exclude<DhOrderStatus, "cancelled">;
  label: string;
  description: string;
  icon: CustomerIconName;
}> = [
  {
    status: "pending",
    label: "Order placed",
    description: "Finding a nearby rider",
    icon: "receipt-outline",
  },
  {
    status: "accepted",
    label: "Rider assigned",
    description: "Heading to the pickup",
    icon: "bicycle-outline",
  },
  {
    status: "picked_up",
    label: "Picked up",
    description: "On the way to drop-off",
    icon: "cube-outline",
  },
  {
    status: "delivered",
    label: "Delivered",
    description: "Package handed over",
    icon: "checkmark-circle-outline",
  },
];

const ACTOR_LABELS: Record<string, string> = {
  customer: "You",
  rider: "Rider",
  admin: "Support",
  system: "System",
};

const CATEGORY_LABELS: Record<string, string> = {
  parcel: "Parcel",
  document: "Document",
  food: "Food",
  grocery: "Grocery",
  medicine: "Medicine",
  other: "Other",
};

function stepTimestamp(order: DhOrderRow, status: string): string | null {
  switch (status) {
    case "pending":
      return order.created_at;
    case "accepted":
      return order.accepted_at;
    case "picked_up":
      return order.picked_up_at;
    case "delivered":
      return order.delivered_at;
    default:
      return null;
  }
}

function reachedIndex(order: DhOrderRow): number {
  if (order.status === "delivered") {
    return 3;
  }
  if (order.status === "picked_up") {
    return 2;
  }
  if (order.status === "accepted") {
    return 1;
  }
  return 0;
}

function StarPicker({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
}) {
  const { colors } = useZingoTheme();
  return (
    <View style={{ gap: 6 }}>
      <ZingoText variant="label" tone="muted">
        {label}
      </ZingoText>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Pressable
            key={star}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${star} star${star === 1 ? "" : "s"}`}
            accessibilityState={{ selected: star <= value }}
            onPress={() => onChange(star)}
            hitSlop={6}
          >
            <IonIcon
              name={star <= value ? "star" : "star-outline"}
              size={32}
              color={star <= value ? colors.iosOrange : colors.placeholder}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon?: CustomerIconName;
  label: string;
  value: string;
}) {
  const { colors } = useZingoTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 14,
        paddingVertical: 7,
      }}
    >
      <ZingoText variant="bodySmall" tone="muted">
        {label}
      </ZingoText>
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          justifyContent: "flex-end",
          alignItems: "flex-start",
          gap: 6,
        }}
      >
        {icon ? <IonIcon name={icon} size={15} color={colors.muted} /> : null}
        <ZingoText
          variant="bodySmall"
          style={{ textAlign: "right", color: colors.content, fontWeight: "500" }}
        >
          {value}
        </ZingoText>
      </View>
    </View>
  );
}

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, loading: authLoading } = useAuth();
  const router = useRouter();
  const isTablet = useIsTablet();
  const { colors } = useZingoTheme();

  const [bundle, setBundle] = useState<OrderDetailBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [riderRating, setRiderRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const orderId = typeof id === "string" ? id : null;
  const userId = session?.user.id ?? null;

  const load = useCallback(
    async (showSpinner: boolean) => {
      if (!orderId || !userId) {
        setBundle(null);
        setLoading(false);
        return;
      }
      if (showSpinner) {
        setLoading(true);
      }
      try {
        const next = await loadOrderDetail(orderId);
        if (!next) {
          setBundle(null);
          setError("Order not found or not accessible.");
        } else {
          setBundle(next);
          setError(null);
        }
      } catch (caught) {
        setError(errorMessage(caught, "Couldn't load this delivery."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orderId, userId],
  );

  useFocusEffect(
    useCallback(() => {
      if (authLoading) {
        return;
      }
      if (!userId) {
        setLoading(false);
        return;
      }
      void load(false);
    }, [authLoading, load, userId]),
  );

  const orderStatus = bundle?.order.status ?? null;
  useEffect(() => {
    if (!orderId || !userId || !orderStatus || !isActiveStatus(orderStatus)) {
      return;
    }
    const timer = setInterval(() => {
      void load(false);
    }, 25000);
    return () => clearInterval(timer);
  }, [load, orderId, orderStatus, userId]);

  async function handleCancel() {
    if (!orderId) {
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      await cancelOrder(orderId, cancelReason.trim() || null);
      setCancelOpen(false);
      setCancelReason("");
      await load(false);
    } catch (caught) {
      setCancelError(errorMessage(caught, "Couldn't cancel this delivery."));
    } finally {
      setCancelling(false);
    }
  }

  async function handleSubmitFeedback() {
    if (!orderId || !userId) {
      return;
    }
    if (rating < 1) {
      setFeedbackError("Choose a star rating for your delivery.");
      return;
    }
    setSubmittingFeedback(true);
    setFeedbackError(null);
    try {
      const saved = await submitFeedback({
        orderId,
        customerId: userId,
        rating,
        riderRating: riderRating > 0 ? riderRating : null,
        comment,
      });
      setBundle((prev) => (prev ? { ...prev, feedback: saved } : prev));
      setFeedbackOpen(false);
      setRating(0);
      setRiderRating(0);
      setComment("");
    } catch (caught) {
      setFeedbackError(
        errorMessage(caught, "Couldn't submit your feedback."),
      );
    } finally {
      setSubmittingFeedback(false);
    }
  }

  if (authLoading) {
    return (
      <ZingoScreen>
        <ZingoLoading />
      </ZingoScreen>
    );
  }

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  if (loading && !bundle) {
    return (
      <ZingoScreen>
        <ZingoLoading />
      </ZingoScreen>
    );
  }

  if (!bundle) {
    return (
      <ZingoScrollScreen>
        <ZingoNotice>{error ?? "Order not found or not accessible."}</ZingoNotice>
        <ZingoButton
          title="Back to deliveries"
          variant="secondary"
          onPress={() => router.replace("/(tabs)/orders")}
        />
      </ZingoScrollScreen>
    );
  }

  const { order, history, feedback } = bundle;
  const status = order.status;
  const statusText = isDhOrderStatus(status)
    ? DH_ORDER_STATUS_LABELS[status]
    : status;
  const isCancelled = status === "cancelled";
  const currentStep = isCancelled ? -1 : reachedIndex(order);
  const canCancel = canCustomerCancel(status);
  const categoryLabel =
    CATEGORY_LABELS[order.package_category] ?? order.package_category;

  return (
    <ZingoScreen>
      <ZingoScrollScreen
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void load(false);
        }}
        contentContainerStyle={isTablet ? { maxWidth: 920, alignSelf: "center", width: "100%" } : undefined}
      >
        {error ? <ZingoNotice>{error}</ZingoNotice> : null}

        <ZingoCard style={{ gap: 10, padding: 18, borderRadius: 22 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <ZingoText variant="eyebrow" tone="brand">
              {order.order_code}
            </ZingoText>
            <StatusBadge
              label={statusLabel(status)}
              tone={statusTone(status)}
            />
          </View>
          <ZingoText variant="title2">
            {isCancelled ? "Delivery cancelled" : statusText}
          </ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            Placed {formatDateTime(order.created_at)}
            {order.delivered_at
              ? ` · Delivered ${formatDateTime(order.delivered_at)}`
              : ""}
          </ZingoText>
          {order.cancellation_reason ? (
            <ZingoText variant="caption" tone="muted">
              Reason: {order.cancellation_reason}
            </ZingoText>
          ) : null}
        </ZingoCard>

        {!isCancelled ? (
          <ZingoCard style={{ gap: 0, padding: 16 }}>
            {STEPS.map((step, index) => {
              const done = index < currentStep;
              const current = index === currentStep;
              const timestamp = stepTimestamp(order, step.status);
              const active = done || current;
              return (
                <View key={step.status} style={{ flexDirection: "row", gap: 12 }}>
                  <View style={{ alignItems: "center", width: 32 }}>
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 16,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: done
                          ? colors.successBackground
                          : current
                            ? colors.brand700
                            : colors.fill,
                        borderWidth: current ? 2 : 0,
                        borderColor: colors.brand200,
                      }}
                    >
                      <IonIcon
                        name={done ? "checkmark" : step.icon}
                        size={16}
                        color={
                          current
                            ? colors.white
                            : done
                              ? colors.successForeground
                              : colors.placeholder
                        }
                      />
                    </View>
                    {index < STEPS.length - 1 ? (
                      <View
                        style={{
                          width: 2,
                          flex: 1,
                          minHeight: 28,
                          backgroundColor:
                            index < currentStep
                              ? colors.brand700
                              : colors.separator,
                        }}
                      />
                    ) : null}
                  </View>
                  <View
                    style={{
                      flex: 1,
                      paddingBottom: index < STEPS.length - 1 ? 18 : 0,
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
                      <ZingoText
                        variant="body"
                        style={{
                          fontWeight: "600",
                          fontSize: 15,
                          color: active ? colors.content : colors.placeholder,
                        }}
                      >
                        {step.label}
                      </ZingoText>
                      {active && timestamp ? (
                        <ZingoText variant="caption" tone="subtle">
                          {formatTime(timestamp)}
                        </ZingoText>
                      ) : null}
                    </View>
                    <ZingoText
                      variant="caption"
                      tone={active ? "muted" : "subtle"}
                    >
                      {current && !done
                        ? step.description
                        : done
                          ? `Completed${timestamp ? ` · ${formatDateTime(timestamp)}` : ""}`
                          : step.description}
                    </ZingoText>
                  </View>
                </View>
              );
            })}
          </ZingoCard>
        ) : null}

        <ZingoCard style={{ gap: 4, padding: 16 }}>
          <ZingoText variant="eyebrow" tone="muted">
            ROUTE
          </ZingoText>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 6 }}>
            <View style={{ alignItems: "center", paddingTop: 4 }}>
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: colors.brandAccent,
                }}
              />
              <View
                style={{
                  width: 2,
                  flex: 1,
                  minHeight: 28,
                  backgroundColor: colors.separator,
                  marginVertical: 2,
                }}
              />
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  backgroundColor: colors.brand700,
                }}
              />
            </View>
            <View style={{ flex: 1, gap: 16 }}>
              <View style={{ gap: 1 }}>
                <ZingoText variant="caption" tone="subtle">
                  Pickup
                </ZingoText>
                <ZingoText variant="body" style={{ fontSize: 15 }}>
                  {order.pickup_address_text}
                </ZingoText>
              </View>
              <View style={{ gap: 1 }}>
                <ZingoText variant="caption" tone="subtle">
                  Drop-off
                </ZingoText>
                <ZingoText variant="body" style={{ fontSize: 15 }}>
                  {order.dropoff_address_text}
                </ZingoText>
              </View>
            </View>
          </View>
        </ZingoCard>

        <ZingoCard style={{ gap: 2, padding: 16 }}>
          <ZingoText variant="eyebrow" tone="muted">
            PACKAGE & PAYMENT
          </ZingoText>
          <DetailRow
            icon="cube-outline"
            label="Package"
            value={order.package_description}
          />
          <DetailRow label="Category" value={categoryLabel} />
          {order.package_weight_kg !== null ? (
            <DetailRow
              label="Weight"
              value={`${Number(order.package_weight_kg)} kg`}
            />
          ) : null}
          {order.customer_notes ? (
            <DetailRow label="Notes" value={order.customer_notes} />
          ) : null}
          <View
            style={{
              height: 0.5,
              backgroundColor: colors.separator,
              marginVertical: 6,
            }}
          />
          <DetailRow
            label="Delivery fee"
            value={formatBdtDecimal(Number(order.delivery_fee))}
          />
          <DetailRow
            label="Cash on delivery"
            value={formatBdtDecimal(Number(order.cod_amount))}
          />
          <DetailRow
            label="Total collectable"
            value={formatBdtDecimal(Number(order.total_collectable))}
          />
          <DetailRow label="Payment" value="Cash on delivery" />
        </ZingoCard>

        {order.rider_id ? (
          <ZingoCard style={{ gap: 4, padding: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <ListIcon icon="bicycle-outline" />
              <View style={{ flex: 1 }}>
                <ZingoText variant="body" style={{ fontWeight: "600" }}>
                  Rider assigned
                </ZingoText>
                <ZingoText variant="caption" tone="muted">
                  Your rider will contact you using the phone number on your
                  order.
                </ZingoText>
              </View>
            </View>
          </ZingoCard>
        ) : null}

        {history.length > 0 ? (
          <ZingoCard style={{ gap: 10, padding: 16 }}>
            <ZingoText variant="eyebrow" tone="muted">
              ACTIVITY
            </ZingoText>
            {history.map((entry) => (
              <View
                key={entry.id}
                style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: colors.brand700,
                    marginTop: 6,
                  }}
                />
                <View style={{ flex: 1, gap: 1 }}>
                  <ZingoText variant="bodySmall" style={{ fontWeight: "500" }}>
                    {isDhOrderStatus(entry.to_status)
                      ? DH_ORDER_STATUS_LABELS[entry.to_status]
                      : entry.to_status}
                  </ZingoText>
                  <ZingoText variant="caption" tone="muted">
                    {ACTOR_LABELS[entry.actor_role] ?? entry.actor_role} ·{" "}
                    {formatDateTime(entry.created_at)}
                  </ZingoText>
                  {entry.reason ? (
                    <ZingoText variant="caption" tone="subtle">
                      {entry.reason}
                    </ZingoText>
                  ) : null}
                </View>
              </View>
            ))}
          </ZingoCard>
        ) : null}

        {feedback ? (
          <ZingoCard style={{ gap: 8, padding: 16 }}>
            <ZingoText variant="eyebrow" tone="muted">
              YOUR FEEDBACK
            </ZingoText>
            <View style={{ flexDirection: "row", gap: 4 }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <IonIcon
                  key={star}
                  name={star <= feedback.rating ? "star" : "star-outline"}
                  size={20}
                  color={
                    star <= feedback.rating
                      ? colors.iosOrange
                      : colors.placeholder
                  }
                />
              ))}
            </View>
            {feedback.comment ? (
              <ZingoText variant="bodySmall" tone="muted">
                “{feedback.comment}”
              </ZingoText>
            ) : null}
          </ZingoCard>
        ) : null}

        {status === "delivered" && !feedback ? (
          <ZingoCard style={{ gap: 8, padding: 16 }}>
            <ZingoText variant="cardTitle">How was your delivery?</ZingoText>
            <ZingoText variant="bodySmall" tone="muted">
              Your rating helps keep ZingoDelivery reliable for everyone.
            </ZingoText>
            <ZingoButton
              title="Rate delivery"
              variant="tinted"
              size="sm"
              onPress={() => {
                setFeedbackError(null);
                setFeedbackOpen(true);
              }}
            />
          </ZingoCard>
        ) : null}

        {canCancel ? (
          <ZingoButton
            title="Cancel delivery"
            variant="danger"
            onPress={() => {
              setCancelError(null);
              setCancelOpen(true);
            }}
          />
        ) : null}

        <ZingoButton
          title="Report an issue"
          variant="secondary"
          onPress={() =>
            router.push({
              pathname: "/support",
              params: { orderId: order.id },
            })
          }
        />

        <ZingoText variant="caption" tone="subtle" style={{ textAlign: "center" }}>
          Need help? Open Help & support from your profile or the button above.
        </ZingoText>
      </ZingoScrollScreen>

      <ZingoSheet
        visible={cancelOpen}
        title="Cancel delivery?"
        subtitle="You can cancel while the order is still finding or waiting for a rider."
        onClose={() => {
          if (!cancelling) {
            setCancelOpen(false);
          }
        }}
        footer={
          <View style={{ gap: 8 }}>
            {cancelError ? <ZingoNotice>{cancelError}</ZingoNotice> : null}
            <ZingoButton
              title={cancelling ? "Cancelling…" : "Cancel delivery"}
              variant="danger"
              loading={cancelling}
              disabled={cancelling}
              onPress={() => void handleCancel()}
            />
            <ZingoButton
              title="Keep delivery"
              variant="secondary"
              disabled={cancelling}
              onPress={() => setCancelOpen(false)}
            />
          </View>
        }
      >
        <ZingoInput
          label="Reason (optional)"
          placeholder="e.g. Ordered by mistake"
          value={cancelReason}
          onChangeText={setCancelReason}
          multiline
          style={{ minHeight: 70, textAlignVertical: "top" }}
        />
        <ZingoText variant="caption" tone="muted">
          Once a rider has picked up your package, the order can no longer be
          cancelled in the app.
        </ZingoText>
      </ZingoSheet>

      <ZingoSheet
        visible={feedbackOpen}
        title="Rate your delivery"
        subtitle={`Order ${order.order_code}`}
        onClose={() => {
          if (!submittingFeedback) {
            setFeedbackOpen(false);
          }
        }}
        footer={
          <View style={{ gap: 8 }}>
            {feedbackError ? <ZingoNotice>{feedbackError}</ZingoNotice> : null}
            <ZingoButton
              title={submittingFeedback ? "Sending…" : "Submit feedback"}
              loading={submittingFeedback}
              disabled={submittingFeedback}
              onPress={() => void handleSubmitFeedback()}
            />
          </View>
        }
      >
        <StarPicker value={rating} onChange={setRating} label="Delivery rating" />
        <StarPicker
          value={riderRating}
          onChange={setRiderRating}
          label="Rider rating (optional)"
        />
        <ZingoInput
          label="Comment (optional)"
          placeholder="Tell us what went well or what to improve"
          value={comment}
          onChangeText={setComment}
          multiline
          style={{ minHeight: 88, textAlignVertical: "top" }}
        />
      </ZingoSheet>
    </ZingoScreen>
  );
}
