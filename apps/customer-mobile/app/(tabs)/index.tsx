import { Link } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import {
  DH_ORDER_STATUS_LABELS,
  DH_ORDER_STATUSES,
} from "@deliveryhobe/domain";

import { useAuth } from "@/auth/AuthProvider";

export default function HomeScreen() {
  const { session } = useAuth();
  const name = session?.user.email ?? session?.user.phone ?? "customer";

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.eyebrow}>DELIVERYHOBE CUSTOMER</Text>
      <Text style={styles.title}>Hello, {name}</Text>
      <Text style={styles.body}>
        This Phase 6A shell connects to the shared Supabase backend. Order
        creation, address picker, live tracking and payment screens are not
        implemented yet.
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Shared order lifecycle</Text>
        {DH_ORDER_STATUSES.map((status) => (
          <Text key={status} style={styles.row}>
            {status} — {DH_ORDER_STATUS_LABELS[status]}
          </Text>
        ))}
      </View>

      <Link href="/orders" style={styles.link}>
        View my delivery orders
      </Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, backgroundColor: "#F8FAFC", flexGrow: 1 },
  eyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, color: "#0E7490" },
  title: { fontSize: 26, fontWeight: "800", color: "#0F172A" },
  body: { fontSize: 15, lineHeight: 22, color: "#475569" },
  card: {
    marginTop: 8,
    padding: 16,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    gap: 6,
  },
  cardTitle: { fontSize: 16, fontWeight: "700", color: "#0F172A", marginBottom: 4 },
  row: { fontSize: 14, color: "#334155" },
  link: { marginTop: 12, fontSize: 16, fontWeight: "700", color: "#0E7490" },
});
