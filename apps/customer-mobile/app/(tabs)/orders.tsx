import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { DH_ORDER_STATUS_LABELS, isDhOrderStatus } from "@zingodelivery/domain";
import {
  ZingoBadge,
  ZingoButton,
  ZingoCard,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";

type OrderRow = {
  id: string;
  order_code: string;
  status: string;
  pickup_address_text: string;
  dropoff_address_text: string;
  delivery_fee: number;
  cod_amount: number;
  created_at: string;
};

function statusLabel(status: string): string {
  return isDhOrderStatus(status) ? DH_ORDER_STATUS_LABELS[status] : status;
}

function statusTone(status: string): "brand" | "success" | "warning" | "danger" {
  if (status === "delivered") {
    return "success";
  }
  if (status === "cancelled") {
    return "danger";
  }
  if (status === "pending") {
    return "warning";
  }
  return "brand";
}

export default function OrdersScreen() {
  const { session } = useAuth();
  const router = useRouter();
  const { colors, spacing } = useZingoTheme();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) {
      setOrders([]);
      setError(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    supabase
      .from("dh_orders")
      .select(
        "id, order_code, status, pickup_address_text, dropoff_address_text, delivery_fee, cod_amount, created_at",
      )
      .eq("customer_id", userId)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error: queryError }) => {
        if (!active) {
          return;
        }
        if (queryError) {
          setError(queryError.message);
        } else {
          setOrders((data ?? []) as OrderRow[]);
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session?.user.id]);

  return (
    <ZingoScrollScreen>
      <View style={{ gap: spacing["2xs"] }}>
        <ZingoText variant="eyebrow" tone="brand">
          Zingo Customer
        </ZingoText>
        <ZingoText variant="title1">My orders</ZingoText>
        <ZingoText variant="bodySmall" tone="muted">
          Row Level Security limits this list to orders owned by your signed-in
          account.
        </ZingoText>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.brand700} />
      ) : null}
      {error ? <ZingoNotice>{error}</ZingoNotice> : null}

      {!loading && !error && orders.length === 0 ? (
        <ZingoCard>
          <ZingoText variant="cardTitle">No deliveries yet</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            No Zingo delivery orders yet. New orders you place will appear here
            with their live status and cash-on-delivery total.
          </ZingoText>
        </ZingoCard>
      ) : null}

      {orders.map((order) => (
        <ZingoCard key={order.id}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: spacing.xs,
            }}
          >
            <ZingoText variant="eyebrow" tone="brand">
              {order.order_code}
            </ZingoText>
            <ZingoBadge tone={statusTone(order.status)}>
              {statusLabel(order.status)}
            </ZingoBadge>
          </View>
          <ZingoText variant="body" tone="content">
            {order.pickup_address_text} → {order.dropoff_address_text}
          </ZingoText>
          <ZingoText variant="caption" tone="subtle">
            Fee ৳{Number(order.delivery_fee).toFixed(2)} · COD ৳
            {Number(order.cod_amount).toFixed(2)}
          </ZingoText>
          <ZingoButton
            title="Open delivery details"
            variant="secondary"
            size="sm"
            onPress={() =>
              router.push({
                pathname: "/orders/[id]",
                params: { id: order.id },
              })
            }
            style={{ marginTop: spacing.xs }}
          />
        </ZingoCard>
      ))}
    </ZingoScrollScreen>
  );
}
