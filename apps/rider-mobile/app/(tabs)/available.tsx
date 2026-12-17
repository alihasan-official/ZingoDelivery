import { Link } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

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
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Available orders</Text>
      <Text style={styles.body}>
        Listed through the security-definer RPC so addresses stay hidden until
        a rider claims an order. Claiming is also validated in the database.
      </Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {loading && <ActivityIndicator />}
      {!loading && !error && orders.length === 0 && (
        <Text style={styles.body}>
          No eligible orders right now. Go online with an approved rider profile
          to see matching orders.
        </Text>
      )}
      {orders.map((order) => (
        <View key={order.id} style={styles.card}>
          <Text style={styles.code}>{order.order_code}</Text>
          <Text style={styles.value}>{order.package_description}</Text>
          <Text style={styles.meta}>
            {order.package_category} · {Number(order.distance_km ?? 0).toFixed(1)} km
          </Text>
          <Text style={styles.meta}>
            Delivery fee ৳{Number(order.delivery_fee).toFixed(2)} · COD ৳
            {Number(order.cod_amount).toFixed(2)} · Earning ৳
            {Number(order.rider_earning).toFixed(2)}
          </Text>
          <Pressable
            disabled={busyId === order.id}
            onPress={() => void claim(order.id)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>
              {busyId === order.id ? "Claiming…" : "Claim order"}
            </Text>
          </Pressable>
          <Link href={`/orders/${order.id}`} style={styles.link}>
            Preview route after claim
          </Link>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, backgroundColor: "#FFF7ED", flexGrow: 1 },
  title: { fontSize: 24, fontWeight: "800", color: "#0F172A" },
  body: { fontSize: 14, lineHeight: 20, color: "#475569" },
  error: { color: "#B91C1C", fontSize: 13 },
  card: { padding: 16, borderRadius: 14, backgroundColor: "#FFFFFF", gap: 4 },
  code: { fontSize: 12, fontWeight: "800", color: "#C2410C" },
  value: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  meta: { fontSize: 13, color: "#64748B" },
  button: {
    marginTop: 8,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#C2410C",
    alignItems: "center",
  },
  buttonText: { color: "#FFFFFF", fontWeight: "800" },
  link: { marginTop: 4, fontSize: 13, fontWeight: "700", color: "#C2410C" },
});
