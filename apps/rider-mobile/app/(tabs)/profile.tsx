import { Pressable, StyleSheet, Text, View } from "react-native";

import { useAuth } from "@/auth/AuthProvider";
import { APP_IDENTITY } from "@/config";

export default function ProfileScreen() {
  const { session, signOut } = useAuth();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Rider profile</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Signed in as</Text>
        <Text style={styles.value}>
          {session?.user.email ?? session?.user.phone ?? session?.user.id}
        </Text>
        <Text style={styles.meta}>
          {APP_IDENTITY.appName} · {APP_IDENTITY.androidPackage}
        </Text>
      </View>
      <Pressable onPress={() => void signOut()} style={styles.button}>
        <Text style={styles.buttonText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 16, backgroundColor: "#FFF7ED" },
  title: { fontSize: 24, fontWeight: "800", color: "#0F172A" },
  card: { padding: 16, borderRadius: 14, backgroundColor: "#FFFFFF", gap: 6 },
  label: { fontSize: 12, fontWeight: "700", color: "#64748B", textTransform: "uppercase" },
  value: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  meta: { fontSize: 13, color: "#64748B" },
  button: {
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "#C2410C",
    alignItems: "center",
  },
  buttonText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
});
