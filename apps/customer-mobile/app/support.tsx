import { Redirect, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoButton,
  ZingoCard,
  ZingoInput,
  ZingoLoading,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoSectionHeader,
  ZingoScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import {
  IonIcon,
  ListIcon,
  StatusBadge,
} from "@/components/customer-ui";
import {
  createComplaint,
  loadComplaints,
  loadOrders,
} from "@/customer/api";
import type {
  ComplaintCategory,
  ComplaintRow,
  DhOrderRow,
} from "@/customer/types";
import { errorMessage } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";

const CATEGORIES: ReadonlyArray<{
  value: ComplaintCategory;
  label: string;
  icon: Parameters<typeof IonIcon>[0]["name"];
}> = [
  { value: "late_delivery", label: "Late delivery", icon: "time-outline" },
  { value: "damaged_item", label: "Damaged item", icon: "alert-circle-outline" },
  { value: "rider_behavior", label: "Rider behaviour", icon: "person-outline" },
  { value: "payment", label: "Payment", icon: "card-outline" },
  { value: "other", label: "Other", icon: "ellipsis-horizontal-outline" },
];

const COMPLAINT_LABELS: Record<ComplaintCategory, string> = {
  late_delivery: "Late delivery",
  damaged_item: "Damaged item",
  rider_behavior: "Rider behaviour",
  payment: "Payment",
  other: "Other",
};

function complaintStatusTone(
  status: string,
): "warning" | "brand" | "success" | "danger" | "neutral" {
  switch (status) {
    case "open":
      return "warning";
    case "in_review":
      return "brand";
    case "resolved":
      return "success";
    case "rejected":
      return "danger";
    default:
      return "neutral";
  }
}

function complaintStatusLabel(status: string): string {
  switch (status) {
    case "open":
      return "Open";
    case "in_review":
      return "In review";
    case "resolved":
      return "Resolved";
    case "rejected":
      return "Closed";
    default:
      return status;
  }
}

export default function SupportScreen() {
  const { session, loading: authLoading } = useAuth();
  const params = useLocalSearchParams<{ orderId?: string }>();
  const { colors, spacing } = useZingoTheme();

  const [orders, setOrders] = useState<DhOrderRow[]>([]);
  const [complaints, setComplaints] = useState<ComplaintRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [category, setCategory] = useState<ComplaintCategory>("late_delivery");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const userId = session?.user.id ?? null;
  const initialOrderId =
    typeof params.orderId === "string" ? params.orderId : null;

  useEffect(() => {
    if (initialOrderId) {
      setSelectedOrderId(initialOrderId);
    }
  }, [initialOrderId]);

  const load = useCallback(
    async (showSpinner: boolean) => {
      if (!userId) {
        setOrders([]);
        setComplaints([]);
        setLoading(false);
        return;
      }
      if (showSpinner) {
        setLoading(true);
      }
      try {
        const [orderRows, complaintRows] = await Promise.all([
          loadOrders(userId, 20),
          loadComplaints(userId),
        ]);
        setOrders(orderRows);
        setComplaints(complaintRows);
        setLoadError(null);
      } catch (caught) {
        setLoadError(
          errorMessage(caught, "Couldn't load your support requests."),
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId],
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

  const orderCodes = useMemo(() => {
    const map = new Map<string, string>();
    orders.forEach((order) => map.set(order.id, order.order_code));
    return map;
  }, [orders]);

  const pickerOrders = useMemo(() => orders.slice(0, 8), [orders]);

  async function handleSubmit() {
    if (!userId) {
      return;
    }
    setSubmitError(null);
    setNotice(null);
    const trimmed = description.trim();
    if (trimmed.length < 5) {
      setSubmitError("Describe the issue in at least 5 characters.");
      return;
    }
    if (trimmed.length > 2000) {
      setSubmitError("Description must be 2,000 characters or fewer.");
      return;
    }
    setSubmitting(true);
    try {
      await createComplaint({
        customerId: userId,
        orderId: selectedOrderId,
        category,
        description: trimmed,
      });
      setDescription("");
      setNotice("Your request was sent to the support team.");
      await load(false);
    } catch (caught) {
      setSubmitError(
        errorMessage(caught, "Couldn't submit your request. Please try again."),
      );
    } finally {
      setSubmitting(false);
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

  return (
    <ZingoScrollScreen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load(false);
      }}
    >
      <ZingoCard style={{ gap: 8, padding: 18, borderRadius: 22 }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.brand50,
          }}
        >
          <IonIcon name="chatbubbles-outline" size={22} color={colors.brand700} />
        </View>
        <ZingoText variant="title2">We're here to help</ZingoText>
        <ZingoText variant="bodySmall" tone="muted">
          Report a late, damaged or missing delivery and the Zingo support team
          will follow up. Include the order code when it relates to a booking.
        </ZingoText>
      </ZingoCard>

      {loadError ? <ZingoNotice>{loadError}</ZingoNotice> : null}
      {notice ? <ZingoNotice tone="success">{notice}</ZingoNotice> : null}

      <ZingoSectionHeader
        title="Report an issue"
        subtitle="Choose a topic and add details."
      />
      <ZingoCard style={{ gap: 14, padding: 16 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {CATEGORIES.map((item) => {
            const selected = item.value === category;
            return (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={item.label}
                onPress={() => setCategory(item.value)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  minHeight: 38,
                  paddingHorizontal: 12,
                  borderRadius: 19,
                  borderWidth: selected ? 1.5 : 0.5,
                  borderColor: selected ? colors.brand700 : colors.separator,
                  backgroundColor: selected
                    ? colors.brand50
                    : pressed
                      ? colors.surface2
                      : colors.surface,
                })}
              >
                <IonIcon
                  name={item.icon}
                  size={15}
                  color={selected ? colors.brand700 : colors.muted}
                />
                <ZingoText
                  variant="caption"
                  style={{
                    fontSize: 13,
                    fontWeight: "600",
                    color: selected ? colors.brand700 : colors.content,
                  }}
                >
                  {item.label}
                </ZingoText>
              </Pressable>
            );
          })}
        </View>

        <View style={{ gap: 8 }}>
          <ZingoText variant="label" tone="muted">
            RELATED ORDER (OPTIONAL)
          </ZingoText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: selectedOrderId === null }}
              accessibilityLabel="No specific order"
              onPress={() => setSelectedOrderId(null)}
              style={{
                minHeight: 36,
                paddingHorizontal: 12,
                borderRadius: 18,
                justifyContent: "center",
                borderWidth: selectedOrderId === null ? 1.5 : 0.5,
                borderColor:
                  selectedOrderId === null
                    ? colors.brand700
                    : colors.separator,
                backgroundColor:
                  selectedOrderId === null ? colors.brand50 : colors.surface,
              }}
            >
              <ZingoText
                variant="caption"
                style={{
                  fontWeight: "600",
                  color:
                    selectedOrderId === null ? colors.brand700 : colors.content,
                }}
              >
                General
              </ZingoText>
            </Pressable>
            {pickerOrders.map((order) => {
              const selected = selectedOrderId === order.id;
              return (
                <Pressable
                  key={order.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Order ${order.order_code}`}
                  onPress={() => setSelectedOrderId(order.id)}
                  style={{
                    minHeight: 36,
                    paddingHorizontal: 12,
                    borderRadius: 18,
                    justifyContent: "center",
                    borderWidth: selected ? 1.5 : 0.5,
                    borderColor: selected ? colors.brand700 : colors.separator,
                    backgroundColor: selected ? colors.brand50 : colors.surface,
                  }}
                >
                  <ZingoText
                    variant="caption"
                    style={{
                      fontWeight: "600",
                      color: selected ? colors.brand700 : colors.content,
                    }}
                  >
                    {order.order_code}
                  </ZingoText>
                </Pressable>
              );
            })}
          </View>
          {selectedOrderId &&
          !pickerOrders.some((order) => order.id === selectedOrderId) ? (
            <ZingoText variant="caption" tone="muted">
              Linked to order {orderCodes.get(selectedOrderId) ?? selectedOrderId}.
            </ZingoText>
          ) : null}
        </View>

        <ZingoInput
          label="What happened?"
          placeholder="Share the order details and what went wrong…"
          value={description}
          onChangeText={setDescription}
          multiline
          style={{ minHeight: 110, textAlignVertical: "top" }}
          helper={`${description.trim().length}/2000`}
        />
        {submitError ? <ZingoNotice>{submitError}</ZingoNotice> : null}
        <ZingoButton
          title={submitting ? "Sending…" : "Send to support"}
          loading={submitting}
          disabled={submitting}
          onPress={() => void handleSubmit()}
        />
      </ZingoCard>

      <ZingoSectionHeader
        title="Your requests"
        subtitle={
          complaints.length > 0
            ? `${complaints.length} submitted`
            : "No requests yet"
        }
      />
      {loading && complaints.length === 0 ? (
        <ZingoCard>
          <ZingoText variant="bodySmall" tone="muted">
            Loading your requests…
          </ZingoText>
        </ZingoCard>
      ) : null}
      {!loading && complaints.length === 0 ? (
        <ZingoCard style={{ gap: 4 }}>
          <ZingoText variant="cardTitle">Nothing to show yet</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            Requests you send will appear here with their latest status.
          </ZingoText>
        </ZingoCard>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        {complaints.map((complaint) => (
          <ZingoCard key={complaint.id} style={{ gap: 8, padding: 16 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  flex: 1,
                }}
              >
                <ListIcon icon="chatbubble-ellipses-outline" tint="orange" />
                <View style={{ flex: 1, gap: 1 }}>
                  <ZingoText variant="body" style={{ fontWeight: "600" }}>
                    {COMPLAINT_LABELS[complaint.category] ?? complaint.category}
                  </ZingoText>
                  <ZingoText variant="caption" tone="subtle">
                    {complaint.order_id
                      ? `Order ${orderCodes.get(complaint.order_id) ?? complaint.order_id} · `
                      : ""}
                    {formatDateTime(complaint.created_at)}
                  </ZingoText>
                </View>
              </View>
              <StatusBadge
                label={complaintStatusLabel(complaint.status)}
                tone={complaintStatusTone(complaint.status)}
              />
            </View>
            <ZingoText variant="bodySmall" style={{ color: colors.content }}>
              {complaint.description}
            </ZingoText>
            {complaint.resolution_note ? (
              <View
                style={{
                  padding: 10,
                  borderRadius: 12,
                  backgroundColor: colors.successBackground,
                }}
              >
                <ZingoText variant="caption" tone="success">
                  {complaint.resolution_note}
                </ZingoText>
              </View>
            ) : null}
          </ZingoCard>
        ))}
      </View>
    </ZingoScrollScreen>
  );
}
