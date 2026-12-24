import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";

import {
  ZingoBrandBanner,
  ZingoButton,
  ZingoCard,
  ZingoFlex,
  ZingoGroupedList,
  ZingoListRow,
  ZingoSegmentedControl,
  ZingoSheet,
  ZingoInput,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";
import { ActionRow, ListIcon, ScreenTitle } from "@/components/customer-ui";
import { APP_IDENTITY } from "@/config";
import { updateCustomerProfile } from "@/customer/api";
import { useCustomer } from "@/customer/CustomerProvider";
import { errorMessage } from "@/lib/errors";
import { initialsOf } from "@/lib/format";

type Language = "en" | "bn";

export default function ProfileScreen() {
  const { session, signOut } = useAuth();
  const { profile, refresh } = useCustomer();
  const router = useRouter();
  const { colors, spacing } = useZingoTheme();

  const [editOpen, setEditOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name ?? "");
      setPhone(profile.phone ?? "");
      setLanguage(profile.preferred_language === "bn" ? "bn" : "en");
    }
  }, [profile]);

  const displayName =
    profile?.full_name?.trim() ||
    (typeof session?.user.user_metadata?.full_name === "string"
      ? session.user.user_metadata.full_name
      : "") ||
    "Zingo customer";
  const account =
    session?.user.email ?? session?.user.phone ?? session?.user.id ?? "—";

  function openEdit() {
    setSaveError(null);
    setNotice(null);
    setFullName(profile?.full_name ?? "");
    setPhone(profile?.phone ?? "");
    setLanguage(profile?.preferred_language === "bn" ? "bn" : "en");
    setEditOpen(true);
  }

  async function handleSave() {
    if (!session?.user.id) {
      return;
    }
    setSaveError(null);
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();
    if (trimmedName.length > 0 && trimmedName.length < 2) {
      setSaveError("Full name must be at least 2 characters, or left blank.");
      return;
    }
    if (trimmedName.length > 160) {
      setSaveError("Full name must be 160 characters or fewer.");
      return;
    }
    if (trimmedPhone.length > 32) {
      setSaveError("Phone number must be 32 characters or fewer.");
      return;
    }
    setSaving(true);
    try {
      await updateCustomerProfile(session.user.id, {
        full_name: trimmedName || null,
        phone: trimmedPhone || null,
        preferred_language: language,
      });
      await refresh();
      setEditOpen(false);
      setNotice("Profile updated.");
    } catch (caught) {
      setSaveError(errorMessage(caught, "Couldn't update your profile."));
    } finally {
      setSaving(false);
    }
  }

  function confirmSignOut() {
    Alert.alert("Sign out of Zingo?", "You'll need to sign in again to book or track deliveries.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: () => void signOut(),
      },
    ]);
  }

  return (
    <>
      <ZingoScrollScreen>
        <ScreenTitle
          title="Profile"
          subtitle="Your account, preferences and support."
        />

        {notice ? <ZingoNotice tone="success">{notice}</ZingoNotice> : null}

        <ZingoCard style={{ gap: 0, padding: 0, overflow: "hidden" }}>
          <ZingoBrandBanner
            logoSrc={BRAND_LOGO}
            title={displayName}
            subtitle={account}
          />
        </ZingoCard>

        <ZingoCard>
          <ZingoFlex direction="row" spacing={14} alignItems="center">
          <View
            style={{
              width: 54,
              height: 54,
              borderRadius: 27,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.brand50,
            }}
          >
            <ZingoText
              variant="title2"
              tone="brand"
              style={{ fontSize: 19, lineHeight: 24 }}
            >
              {initialsOf(displayName)}
            </ZingoText>
          </View>
          <ZingoFlex direction="column" spacing={2} style={{ flex: 1 }}>
            <ZingoText variant="cardTitle">{displayName}</ZingoText>
            <ZingoText variant="caption" tone="muted" numberOfLines={1}>
              {account}
            </ZingoText>
            <ZingoText variant="caption" tone="subtle">
              {profile?.preferred_language === "bn"
                ? "Bengali preferred"
                : "English preferred"}
              {profile?.status === "suspended" ? " · Suspended" : ""}
            </ZingoText>
          </ZingoFlex>
          <ZingoButton
            title="Edit"
            variant="tinted"
            size="sm"
            onPress={openEdit}
            style={{ minHeight: 38 }}
          />
                  </ZingoFlex>
        </ZingoCard>

        <ZingoGroupedList>
          <ZingoListRow
            title="Help & complaints"
            subtitle="Report a delivery problem or contact support"
            leading={<ListIcon icon="help-buoy-outline" tint="orange" />}
            onPress={() => router.push("/support")}
          />
          <ZingoListRow
            title="Saved addresses"
            subtitle="Manage pickup and drop-off places"
            leading={<ListIcon icon="location-outline" />}
            onPress={() => router.push("/(tabs)/addresses")}
          />
          <ZingoListRow
            title="Delivery history"
            subtitle="Review past deliveries and receipts"
            leading={<ListIcon icon="receipt-outline" />}
            onPress={() => router.push("/(tabs)/orders")}
            showSeparator={false}
          />
        </ZingoGroupedList>

        <ZingoCard style={{ gap: 4, padding: 16 }}>
          <ZingoText variant="eyebrow" tone="muted">
            ABOUT THIS APP
          </ZingoText>
          <ZingoFlex direction="column" spacing={8} style={{ marginTop: 6 }}>
            <InfoRow label="App" value={APP_IDENTITY.appName} />
            <InfoRow label="Version" value={Constants.expoConfig?.version ?? "0.2.0"} />
            <InfoRow
              label="Android package"
              value={APP_IDENTITY.androidPackage}
            />
            <InfoRow label="Payments" value="Cash on delivery" />
          </ZingoFlex>
        </ZingoCard>

        <ActionRow
          icon="log-out-outline"
          title="Sign out"
          subtitle="End this session on your phone"
          destructive
          onPress={confirmSignOut}
        />
      </ZingoScrollScreen>

      <ZingoSheet
        visible={editOpen}
        title="Edit profile"
        subtitle="Used by riders to reach you about deliveries."
        onClose={() => {
          if (!saving) {
            setEditOpen(false);
          }
        }}
        footer={
          <ZingoFlex direction="column" spacing={8}>
            {saveError ? <ZingoNotice>{saveError}</ZingoNotice> : null}
            <ZingoButton
              title={saving ? "Saving…" : "Save changes"}
              loading={saving}
              disabled={saving}
              onPress={() => void handleSave()}
            />
          </ZingoFlex>
        }
      >
        <ZingoFlex direction="column" spacing={spacing.sm}>
          <ZingoInput
            label="Full name"
            placeholder="e.g. Ayesha Rahman"
            value={fullName}
            onChangeText={setFullName}
            autoCapitalize="words"
          />
          <ZingoInput
            label="Phone number"
            placeholder="+880 1XXXXXXXXX"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
          <ZingoFlex direction="column" spacing={7}>
            <ZingoText variant="label" tone="muted" style={{ paddingHorizontal: 4 }}>
              Preferred language
            </ZingoText>
            <ZingoSegmentedControl<Language>
              value={language}
              onChange={setLanguage}
              options={[
                { value: "en", label: "English" },
                { value: "bn", label: "বাংলা" },
              ]}
            />
          </ZingoFlex>
        </ZingoFlex>
      </ZingoSheet>
    </>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <ZingoFlex
      direction="row"
      spacing={12}
      justifyContent="space-between"
      alignItems="center"
    >
      <ZingoText variant="bodySmall" tone="muted">
        {label}
      </ZingoText>
      <ZingoText
        variant="bodySmall"
        style={{ fontWeight: "500", flexShrink: 1, textAlign: "right" }}
      >
        {value}
      </ZingoText>
    </ZingoFlex>
  );
}
