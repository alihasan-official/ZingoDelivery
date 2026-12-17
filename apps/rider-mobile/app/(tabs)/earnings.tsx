import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";

type LedgerRow = {
  id: string;
  entry_type: string;
  amount: number;
  status: string;
  description: string | null;
  created_at: string;
};

export default function EarningsScreen() {
  const { session } = useAuth();
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) {
      return;
    }
    let active = true;
    supabase
      .from("dh_rider_earnings_ledger")
      .select("id, entry_type, amount, status, description, created_at")
      .eq("rider_id", userId)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error: queryError }) => {
        if (!active) {
          return;
        }
        if (queryError) {
          setError(queryError.message);
        } else {
          setRows((data ?? []) as LedgerRow[]);
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session?.user.id]);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Earnings ledger</Text>
      {loading && <ActivityIndicator />}
      {error && <Text style={styles.error}>{error}</Text>}
      {!loading && !error && rows.length === 0 && (
        <Text style={styles.body}>
          No ledger entries yet. Delivery earnings are created when an assigned
          rider completes a delivery.
        </Text>
      )}
      {rows.map((row) => (
        <View key={row.id} style={styles.card}>
          <Text style={styles.value}>
            {row.entry_type} · ৳{Number(row.amount).toFixed(2)}
          </Text>
          <Text style={styles.meta}>
            {row.status} · {new Date(row.created_at).toLocaleString()}
          </Text>
          {row.description && <Text style={styles.body}>{row.description}</Text>}
        </View>
      ))}
      <Text style={styles.note}>
        Payout requests and withdrawal rails are not implemented in Phase 6A.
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
  value: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  meta: { fontSize: 13, color: "#64748B" },
  note: { fontSize: 12, lineHeight: 18, color: "#7C2D12", marginTop: 8 },
});
