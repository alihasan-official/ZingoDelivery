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

export default function OrdersScreen() {
  const { session } = useAuth();
  const [orders, setOrders] = useState<OrderRow[]>([]);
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
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>My orders</Text>
      {loading && <ActivityIndicator />}
      {error && <Text style={styles.error}>{error}</Text>}
      {!loading && !error && orders.length === 0 && (
        <Text style={styles.body}>
          No DeliveryHobe orders yet. Row Level Security limits this list to
          orders owned by the signed-in customer.
        </Text>
      )}
      {orders.map((order) => (
        <View key={order.id} style={styles.card}>
          <Text style={styles.code}>{order.order_code}</Text>
          <Text style={styles.status}>{statusLabel(order.status)}</Text>
          <Text style={styles.body}>
            {order.pickup_address_text} → {order.dropoff_address_text}
          </Text>
          <Text style={styles.meta}>
            Fee ৳{Number(order.delivery_fee).toFixed(2)} · COD ৳
            {Number(order.cod_amount).toFixed(2)}
          </Text>
          <Link href={`/orders/${order.id}`} style={styles.link}>
            Open delivery details
          </Link>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, backgroundColor: "#F8FAFC", flexGrow: 1 },
  title: { fontSize: 24, fontWeight: "800", color: "#0F172A" },
  body: { fontSize: 14, lineHeight: 20, color: "#475569" },
  error: { color: "#B91C1C", fontSize: 14 },
  card: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    gap: 6,
  },
  code: { fontSize: 12, fontWeight: "800", color: "#0E7490" },
  status: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  meta: { fontSize: 13, color: "#64748B" },
  link: { marginTop: 4, fontSize: 14, fontWeight: "700", color: "#0E7490" },
});
