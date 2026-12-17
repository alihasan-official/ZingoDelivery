import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import {
  ZingoBrandBanner,
  ZingoButton,
  ZingoCard,
  ZingoLabelValue,
  ZingoLoading,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";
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
  const { spacing } = useZingoTheme();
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
      <ZingoScreen>
        <ZingoLoading />
      </ZingoScreen>
    );
  }

  const approved = profile?.approval_status === "approved";
  const online = duty?.status === "online" || duty?.status === "on_delivery";

  return (
    <ZingoScrollScreen>
      <ZingoBrandBanner
        logoSrc={BRAND_LOGO}
        title="Duty status"
        subtitle="Manage availability and review your rider approval before claiming deliveries."
      />

      {error ? <ZingoNotice>{error}</ZingoNotice> : null}

      <ZingoCard>
        <ZingoText variant="cardTitle">Rider account</ZingoText>
        <ZingoLabelValue
          label="Approval"
          value={profile?.approval_status ?? "No rider profile"}
        />
        <ZingoLabelValue label="Current duty" value={duty?.status ?? "offline"} />
        <ZingoLabelValue
          label="Service area"
          value={profile?.service_area_id ?? "not assigned"}
        />
        <ZingoLabelValue
          label="COD limit"
          value={`৳${Number(profile?.max_cod_limit ?? 0).toFixed(0)}`}
        />
      </ZingoCard>

      {approved ? (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <ZingoButton
              title="Go online"
              loading={busy}
              disabled={busy || online}
              onPress={() => void updateDuty("online")}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ZingoButton
              title="Go offline"
              variant="secondary"
              disabled={busy || !online}
              onPress={() => void updateDuty("offline")}
            />
          </View>
        </View>
      ) : (
        <ZingoCard>
          <ZingoText variant="cardTitle">Approval required</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            Your rider profile must be approved by an administrator before you
            can go online or claim orders.
          </ZingoText>
        </ZingoCard>
      )}

      <ZingoText variant="caption" tone="subtle">
        Phase 6A note: background location tracking, push notifications and
        route navigation are not implemented or tested yet.
      </ZingoText>
    </ZingoScrollScreen>
  );
}
