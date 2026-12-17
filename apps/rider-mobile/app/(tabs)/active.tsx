import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { DH_ORDER_STATUS_LABELS, isDhOrderStatus } from "@deliveryhobe/domain";
import {
  ZingoBadge,
  ZingoButton,
  ZingoCard,
  ZingoLoading,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";

type ActiveOrder = {
  id: string;
  order_code: string;
  status: string;
  pickup_address_text: string;
  dropoff_address_text: string;
  cod_amount: number;
  rider_earning: number;
};

export default function ActiveOrdersScreen() {
  const { session } = useAuth();
  const router = useRouter();
  const { spacing } = useZingoTheme();
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) {
      return;
    }
    let active = true;
    setLoading(true);
    supabase
      .from("dh_orders")
      .select(
        "id, order_code, status, pickup_address_text, dropoff_address_text, cod_amount, rider_earning",
      )
      .eq("rider_id", userId)
      .in("status", ["accepted", "picked_up"])
      .order("created_at", { ascending: false })
      .then(({ data, error: queryError }) => {
        if (!active) {
          return;
        }
        if (queryError) {
          setError(queryError.message);
        } else {
          setOrders((data ?? []) as ActiveOrder[]);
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
          Zingo Rider
        </ZingoText>
        <ZingoText variant="title1">Active deliveries</ZingoText>
      </View>

      {loading ? <ZingoLoading /> : null}
      {error ? <ZingoNotice>{error}</ZingoNotice> : null}

      {!loading && !error && orders.length === 0 ? (
        <ZingoCard>
          <ZingoText variant="cardTitle">No active delivery</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            Claim an available order first and it will appear here.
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
            <ZingoBadge tone="brand">
              {isDhOrderStatus(order.status)
                ? DH_ORDER_STATUS_LABELS[order.status]
                : order.status}
            </ZingoBadge>
          </View>
          <ZingoText variant="body">
            {order.pickup_address_text} → {order.dropoff_address_text}
          </ZingoText>
          <ZingoText variant="caption" tone="subtle">
            Collect COD ৳{Number(order.cod_amount).toFixed(2)} · Earning ৳
            {Number(order.rider_earning).toFixed(2)}
          </ZingoText>
          <ZingoButton
            title="Open order"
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

      <ZingoText variant="caption" tone="subtle">
        Pickup/delivery proof capture and completion actions call the secure RPCs
        planned for the next implementation phase; only claiming and duty
        toggles are wired in this shell.
      </ZingoText>
    </ZingoScrollScreen>
  );
}
