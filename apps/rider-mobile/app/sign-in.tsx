import { Redirect } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import {
  ZingoBrandBanner,
  ZingoButton,
  ZingoInput,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";
import { supabase } from "@/lib/supabase";

export default function RiderSignInScreen() {
  const { session } = useAuth();
  const { colors, spacing } = useZingoTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session) {
    return <Redirect href="/(tabs)" />;
  }

  async function handleSignIn() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Enter your rider email address and password.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });
    if (signInError) {
      setError(
        /invalid login credentials/i.test(signInError.message)
          ? "That email and password did not match a Zingo account."
          : signInError.message,
      );
    }
    setBusy(false);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            padding: spacing.lg,
            gap: spacing.md,
            paddingBottom: spacing["3xl"],
          }}
          keyboardShouldPersistTaps="handled"
        >
          <ZingoBrandBanner
            logoSrc={BRAND_LOGO}
            title="Zingo Rider"
            subtitle="Sign in to claim nearby deliveries, collect cash on delivery and track your earnings across Chittagong."
          />

          <ZingoText variant="bodySmall" tone="muted">
            Use the email and password approved for your Zingo rider profile.
            New rider accounts must be activated by the Zingo admin team before
            they can go online.
          </ZingoText>

          <ZingoInput
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            placeholder="you@example.com"
            label="Email address"
            value={email}
            onChangeText={setEmail}
            returnKeyType="next"
          />
          <ZingoInput
            secureTextEntry
            autoCapitalize="none"
            autoComplete="password"
            textContentType="password"
            placeholder="Password"
            label="Password"
            value={password}
            onChangeText={setPassword}
            returnKeyType="done"
            onSubmitEditing={() => void handleSignIn()}
          />

          {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}

          <ZingoButton
            title={busy ? "Signing in…" : "Sign in"}
            loading={busy}
            disabled={busy}
            onPress={() => void handleSignIn()}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
