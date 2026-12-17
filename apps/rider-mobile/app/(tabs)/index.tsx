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

type RiderProfile = {
  approval_status: string;
  service_area_id: string | null;
  max_cod_limit: number;
};

type DutyRow = {
  status: string;
  is_available: boolean;
  current_service_area_id: string | null;
};

export default function DutyScreen() {
  const { session } = useAuth();
  const [profile, setProfile] = useState<RiderProfile | null>(null);
  const [duty, setDuty] = useState<DutyRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const userId = session?.user.id;
    if (!userId) {
      return;
    }
    setLoading(true);
    const [profileResult, dutyResult] = await Promise.all([
      supabase
        .from("dh_rider_profiles")
        .select("approval_status, service_area_id, max_cod_limit")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("dh_rider_duty")
        .select("status, is_available, current_service_area_id")
        .eq("rider_id", userId)
        .maybeSingle(),
    ]);
    if (profileResult.error) {
      setError(profileResult.error.message);
    } else if (dutyResult.error) {
      setError(dutyResult.error.message);
    } else {
      setProfile((profileResult.data as RiderProfile | null) ?? null);
      setDuty((dutyResult.data as DutyRow | null) ?? null);
    }
    setLoading(false);
  }, [session?.user.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function updateDuty(target: "online" | "offline") {
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("dh_set_rider_duty", {
      p_status: target,
    });
    if (rpcError) {
      setError(rpcError.message);
    }
    await load();
    setBusy(false);
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  const approved = profile?.approval_status === "approved";
  const online = duty?.status === "online" || duty?.status === "on_delivery";

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.eyebrow}>DELIVERYHOBE RIDER</Text>
      <Text style={styles.title}>Duty status</Text>
      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.card}>
        <Text style={styles.label}>Approval</Text>
        <Text style={styles.value}>{profile?.approval_status ?? "No rider profile"}</Text>
        <Text style={styles.label}>Current duty</Text>
        <Text style={styles.value}>{duty?.status ?? "offline"}</Text>
        <Text style={styles.meta}>
          Service area: {profile?.service_area_id ?? "not assigned"} · COD limit ৳
          {Number(profile?.max_cod_limit ?? 0).toFixed(0)}
        </Text>
      </View>

      {approved ? (
        <View style={styles.actions}>
          <Pressable
            disabled={busy || online}
            onPress={() => void updateDuty("online")}
            style={[styles.button, (busy || online) && styles.buttonDisabled]}
          >
            <Text style={styles.buttonText}>Go online</Text>
          </Pressable>
          <Pressable
            disabled={busy || !online}
            onPress={() => void updateDuty("offline")}
            style={[styles.button, styles.secondary, (busy || !online) && styles.buttonDisabled]}
          >
            <Text style={styles.buttonText}>Go offline</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.body}>
          Your rider profile must be approved by an administrator before you can
          go online or claim orders.
        </Text>
      )}

      <Text style={styles.note}>
        Phase 6A note: background location tracking, push notifications and
        route navigation are not implemented or tested yet.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  container: { padding: 20, gap: 12, backgroundColor: "#FFF7ED", flexGrow: 1 },
  eyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, color: "#C2410C" },
  title: { fontSize: 26, fontWeight: "800", color: "#0F172A" },
  body: { fontSize: 14, lineHeight: 20, color: "#475569" },
  card: { padding: 16, borderRadius: 14, backgroundColor: "#FFFFFF", gap: 4 },
  label: { fontSize: 11, fontWeight: "800", color: "#64748B", textTransform: "uppercase", marginTop: 6 },
  value: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  meta: { fontSize: 13, color: "#64748B", marginTop: 6 },
  actions: { flexDirection: "row", gap: 10 },
  button: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "#C2410C",
    alignItems: "center",
  },
  secondary: { backgroundColor: "#475569" },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  note: { fontSize: 12, lineHeight: 18, color: "#7C2D12" },
  error: { color: "#B91C1C", fontSize: 13 },
});
