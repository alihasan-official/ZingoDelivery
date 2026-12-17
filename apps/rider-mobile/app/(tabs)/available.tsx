import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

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

type AvailableOrder = {
  id: string;
  order_code: string;
  package_description: string;
  package_category: string;
  delivery_fee: number;
  cod_amount: number;
  rider_earning: number;
  distance_km: number | null;
  created_at: string;
};

export default function AvailableOrdersScreen() {
  const { session } = useAuth();
  const router = useRouter();
  const { spacing } = useZingoTheme();
  const [orders, setOrders] = useState<AvailableOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc(
      "dh_list_available_orders",
    );
    if (rpcError) {
      setError(rpcError.message);
      setOrders([]);
    } else {
      setError(null);
      setOrders((data ?? []) as AvailableOrder[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, session?.user.id]);

  async function claim(orderId: string) {
    setBusyId(orderId);
    setError(null);
    const { error: rpcError } = await supabase.rpc("dh_claim_order", {
      p_order_id: orderId,
    });
    if (rpcError) {
      setError(rpcError.message);
    }
    await load();
    setBusyId(null);
  }

  return (
    <ZingoScrollScreen>
      <View style={{ gap: spacing["2xs"] }}>
        <ZingoText variant="eyebrow" tone="brand">
          Zingo Rider
        </ZingoText>
        <ZingoText variant="title1">Available orders</ZingoText>
        <ZingoText variant="bodySmall" tone="muted">
          Listed through the security-definer RPC so addresses stay hidden until
          a rider claims an order. Claiming is also validated in the database.
        </ZingoText>
      </View>

      {error ? <ZingoNotice>{error}</ZingoNotice> : null}
      {loading ? <ZingoLoading /> : null}

      {!loading && !error && orders.length === 0 ? (
        <ZingoCard>
          <ZingoText variant="cardTitle">No eligible orders right now</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            Go online with an approved rider profile to see matching orders.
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
            <ZingoBadge tone="brand">{order.package_category}</ZingoBadge>
          </View>
          <ZingoText variant="body">{order.package_description}</ZingoText>
          <ZingoText variant="caption" tone="subtle">
            {Number(order.distance_km ?? 0).toFixed(1)} km · Delivery fee ৳
            {Number(order.delivery_fee).toFixed(2)} · COD ৳
            {Number(order.cod_amount).toFixed(2)}
          </ZingoText>
          <ZingoText variant="price" tone="content">
            ৳{Number(order.rider_earning).toFixed(2)}
          </ZingoText>
          <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
            <ZingoButton
              title={busyId === order.id ? "Claiming…" : "Claim order"}
              loading={busyId === order.id}
              disabled={busyId === order.id}
              size="sm"
              onPress={() => void claim(order.id)}
            />
            <ZingoButton
              title="Preview route after claim"
              variant="ghost"
              size="sm"
              onPress={() =>
                router.push({
                  pathname: "/orders/[id]",
                  params: { id: order.id },
                })
              }
            />
          </View>
        </ZingoCard>
      ))}
    </ZingoScrollScreen>
  );
}
