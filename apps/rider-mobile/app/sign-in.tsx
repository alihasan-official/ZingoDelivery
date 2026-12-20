import { Redirect } from "expo-router";
import { useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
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
  const { colors } = useZingoTheme();
  const insets = useSafeAreaInsets();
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
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          paddingHorizontal: 16,
          paddingTop: insets.top + 16,
          paddingBottom: Math.max(insets.bottom, 16) + 16,
          gap: 12,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={{
            backgroundColor: colors.brand900,
            borderRadius: 18,
            padding: 14,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Image
              source={BRAND_LOGO}
              resizeMode="contain"
              accessibilityLabel="ZingoDelivery logo"
              style={{ width: 96, height: 40 }}
            />
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <ZingoText
                variant="title2"
                tone="onDark"
                numberOfLines={2}
                style={{ fontSize: 17, lineHeight: 21 }}
              >
                ZingoDelivery Rider
              </ZingoText>
              <ZingoText variant="caption" tone="onDarkMuted">
                Delivery partner sign in
              </ZingoText>
            </View>
          </View>
          <ZingoText variant="caption" tone="onDarkMuted">
            Claim nearby deliveries, collect cash on delivery and track your
            earnings across Chittagong.
          </ZingoText>
        </View>

        <ZingoText variant="caption" tone="muted">
          Use the email and password approved for your Zingo rider profile. New
          rider accounts must be activated by the Zingo admin team before they
          can go online.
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
  );
}
