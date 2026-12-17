import { Redirect } from "expo-router";
import { useState } from "react";

import {
  ZingoBrandBanner,
  ZingoButton,
  ZingoInput,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoText,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";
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
    <ZingoScrollScreen contentContainerStyle={{ justifyContent: "center" }}>
      <ZingoBrandBanner
        logoSrc={BRAND_LOGO}
        title="Sign in to Zingo Customer"
        subtitle="Send and track local deliveries across Chittagong with cash on delivery."
      />

      <ZingoText variant="bodySmall" tone="muted">
        Use your email and password to access your Zingo Customer account. If
        sign-in fails, confirm the Email provider and redirect URLs are enabled
        in the Supabase dashboard.
      </ZingoText>

      <ZingoInput
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="Email"
        label="Email address"
        value={email}
        onChangeText={setEmail}
      />
      <ZingoInput
        secureTextEntry
        placeholder="Password"
        label="Password"
        value={password}
        onChangeText={setPassword}
      />

      {error ? <ZingoNotice>{error}</ZingoNotice> : null}

      <ZingoButton
        title={busy ? "Signing in…" : "Sign in"}
        loading={busy}
        disabled={busy}
        onPress={() => void handleSignIn()}
      />
    </ZingoScrollScreen>
  );
}
