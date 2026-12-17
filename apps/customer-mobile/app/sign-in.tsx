import { Redirect } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";

export default function SignInScreen() {
  const { session } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session) {
    return <Redirect href="/(tabs)" />;
  }

  async function handleSignIn() {
    setBusy(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) {
      setError(signInError.message);
    }
    setBusy(false);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>DELIVERYHOBE CUSTOMER</Text>
      <Text style={styles.title}>Sign in</Text>
      <Text style={styles.body}>
        Email/password auth is wired to Supabase Auth for this scaffold.
        Enable the Email provider and confirm redirect URLs in the Supabase
        dashboard; phone/OTP provider setup is documented in the Phase 6A
        authentication report.
      </Text>
      <TextInput
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        style={styles.input}
      />
      <TextInput
        secureTextEntry
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        style={styles.input}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <Pressable
        disabled={busy}
        onPress={() => void handleSignIn()}
        style={styles.button}
      >
        <Text style={styles.buttonText}>{busy ? "Signing in…" : "Sign in"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12, justifyContent: "center", backgroundColor: "#F8FAFC" },
  eyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, color: "#0E7490" },
  title: { fontSize: 28, fontWeight: "800", color: "#0F172A" },
  body: { fontSize: 14, lineHeight: 20, color: "#475569", marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
  },
  button: {
    marginTop: 8,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: "#0E7490",
    alignItems: "center",
  },
  buttonText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  error: { color: "#B91C1C", fontSize: 13 },
});
