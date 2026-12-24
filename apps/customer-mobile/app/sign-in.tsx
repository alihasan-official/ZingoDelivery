import { Redirect } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ZingoBrandBanner,
  ZingoButton,
  ZingoInput,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoSegmentedControl,
  ZingoText,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";
import { errorMessage } from "@/lib/errors";
import { supabase } from "@/lib/supabase";

type AuthMode = "signin" | "signup";

export default function SignInScreen() {
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (session) {
    return <Redirect href="/(tabs)" />;
  }

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleSignIn() {
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError("Enter your email address and password.");
      return;
    }
    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        throw signInError;
      }
    } catch (caught) {
      setError(errorMessage(caught, "Couldn't sign in. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp() {
    setError(null);
    setNotice(null);
    if (fullName.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }
    if (!email.trim()) {
      setError("Enter your email address.");
      return;
    }
    if (password.length < 6) {
      setError("Use a password with at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone.trim() || null,
          },
        },
      });
      if (signUpError) {
        throw signUpError;
      }
      if (!data.session) {
        setNotice(
          "Account created. Check your inbox to confirm your email, then sign in.",
        );
        setMode("signin");
        setPassword("");
        setConfirmPassword("");
      }
    } catch (caught) {
      setError(errorMessage(caught, "Couldn't create your account."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ZingoScrollScreen
      contentContainerStyle={{
        paddingTop: insets.top + 16,
        paddingBottom: insets.bottom + 32,
        justifyContent: "center",
        gap: 16,
      }}
    >
      <ZingoBrandBanner
        logoSrc={BRAND_LOGO}
        title="Zingo Customer"
        subtitle="Send packages across Chattogram and pay cash on delivery."
      />

      <View style={{ marginTop: 4 }}>
        <ZingoSegmentedControl<AuthMode>
          value={mode}
          onChange={switchMode}
          options={[
            { value: "signin", label: "Sign in" },
            { value: "signup", label: "Create account" },
          ]}
        />
      </View>

      {mode === "signup" ? (
        <>
          <ZingoInput
            autoCapitalize="words"
            textContentType="name"
            placeholder="e.g. Ayesha Rahman"
            label="Full name"
            value={fullName}
            onChangeText={setFullName}
          />
          <ZingoInput
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            placeholder="+880 1XXXXXXXXX"
            label="Phone number (optional)"
            value={phone}
            onChangeText={setPhone}
          />
        </>
      ) : null}

      <ZingoInput
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="you@example.com"
        label="Email address"
        value={email}
        onChangeText={setEmail}
      />
      <ZingoInput
        secureTextEntry
        textContentType={mode === "signup" ? "newPassword" : "password"}
        placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
        label="Password"
        value={password}
        onChangeText={setPassword}
      />
      {mode === "signup" ? (
        <ZingoInput
          secureTextEntry
          textContentType="newPassword"
          placeholder="Re-enter your password"
          label="Confirm password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
        />
      ) : null}

      {error ? <ZingoNotice>{error}</ZingoNotice> : null}
      {notice ? <ZingoNotice tone="success">{notice}</ZingoNotice> : null}

      <ZingoButton
        title={
          busy
            ? mode === "signup"
              ? "Creating account…"
              : "Signing in…"
            : mode === "signup"
              ? "Create account"
              : "Sign in"
        }
        loading={busy}
        disabled={busy}
        onPress={() => {
          if (mode === "signup") {
            void handleSignUp();
          } else {
            void handleSignIn();
          }
        }}
      />

      <ZingoText variant="caption" tone="subtle" style={{ textAlign: "center" }}>
        {mode === "signin"
          ? "New to ZingoDelivery? Create a customer account above."
          : "By creating an account you agree to pay the rider in cash on delivery."}
      </ZingoText>
    </ZingoScrollScreen>
  );
}
