import { Link } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { DH_ORDER_STATUS_LABELS, isDhOrderStatus } from "@deliveryhobe/domain";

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
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Active deliveries</Text>
      {loading && <ActivityIndicator />}
      {error && <Text style={styles.error}>{error}</Text>}
      {!loading && !error && orders.length === 0 && (
        <Text style={styles.body}>
          No active delivery. Claim an available order first.
        </Text>
      )}
      {orders.map((order) => (
        <View key={order.id} style={styles.card}>
          <Text style={styles.code}>{order.order_code}</Text>
          <Text style={styles.value}>
            {isDhOrderStatus(order.status)
              ? DH_ORDER_STATUS_LABELS[order.status]
              : order.status}
          </Text>
          <Text style={styles.body}>
            {order.pickup_address_text} → {order.dropoff_address_text}
          </Text>
          <Text style={styles.meta}>
            Collect COD ৳{Number(order.cod_amount).toFixed(2)} · Earning ৳
            {Number(order.rider_earning).toFixed(2)}
          </Text>
          <Link href={`/orders/${order.id}`} style={styles.link}>
            Open order
          </Link>
        </View>
      ))}
      <Text style={styles.note}>
        Pickup/delivery proof capture and completion actions call the secure RPCs
        planned for the next implementation phase; only claiming and duty
        toggles are wired in this shell.
      </Text>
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
  link: { marginTop: 4, fontSize: 13, fontWeight: "700", color: "#C2410C" },
  note: { fontSize: 12, lineHeight: 18, color: "#7C2D12", marginTop: 8 },
});
