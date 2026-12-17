import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { DH_ORDER_STATUS_LABELS, isDhOrderStatus } from "@deliveryhobe/domain";

import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";

type OrderDetail = {
  id: string;
  order_code: string;
  status: string;
  pickup_address_text: string;
  dropoff_address_text: string;
  package_description: string;
  delivery_fee: number;
  cod_amount: number;
  rider_earning: number;
};

export default function RiderOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id || !session?.user.id) {
      return;
    }
    let active = true;
    setLoading(true);
    supabase
      .from("dh_orders")
      .select(
        "id, order_code, status, pickup_address_text, dropoff_address_text, package_description, delivery_fee, cod_amount, rider_earning",
      )
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error: queryError }) => {
        if (!active) {
          return;
        }
        if (queryError) {
          setError(queryError.message);
        } else if (!data) {
          setError("Order not found or not assigned to you.");
        } else {
          setOrder(data as OrderDetail);
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, session?.user.id]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {error && <Text style={styles.error}>{error}</Text>}
      {order && (
        <>
          <Text style={styles.code}>{order.order_code}</Text>
          <Text style={styles.title}>
            {isDhOrderStatus(order.status)
              ? DH_ORDER_STATUS_LABELS[order.status]
              : order.status}
          </Text>
          <View style={styles.card}>
            <Text style={styles.label}>Pickup</Text>
            <Text style={styles.body}>{order.pickup_address_text}</Text>
            <Text style={styles.label}>Drop-off</Text>
            <Text style={styles.body}>{order.dropoff_address_text}</Text>
            <Text style={styles.label}>Package</Text>
            <Text style={styles.body}>{order.package_description}</Text>
            <Text style={styles.meta}>
              COD ৳{Number(order.cod_amount).toFixed(2)} · Earning ৳
              {Number(order.rider_earning).toFixed(2)}
            </Text>
          </View>
          <Text style={styles.meta}>
            Deep link target: dhrider://orders/{order.id}
          </Text>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  container: { padding: 20, gap: 12, backgroundColor: "#FFF7ED", flexGrow: 1 },
  code: { fontSize: 12, fontWeight: "800", color: "#C2410C" },
  title: { fontSize: 24, fontWeight: "800", color: "#0F172A" },
  card: { padding: 16, borderRadius: 14, backgroundColor: "#FFFFFF", gap: 6 },
  label: { fontSize: 11, fontWeight: "800", color: "#64748B", textTransform: "uppercase", marginTop: 6 },
  body: { fontSize: 15, color: "#1E293B" },
  meta: { fontSize: 13, color: "#64748B" },
  error: { color: "#B91C1C", fontSize: 14 },
});
