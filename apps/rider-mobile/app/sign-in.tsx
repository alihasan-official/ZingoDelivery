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

export default function RiderSignInScreen() {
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
        title="Sign in to Zingo Rider"
        subtitle="Claim deliveries, manage duty status and track earnings across Chittagong."
      />

      <ZingoText variant="bodySmall" tone="muted">
        Sign in with a Supabase Auth account. A rider must have a pending rider
        profile approved by an administrator before going online.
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
