import { useEffect, useState } from "react";
import { View } from "react-native";

import {
  ZingoBadge,
  ZingoCard,
  ZingoLoading,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";

type LedgerRow = {
  id: string;
  entry_type: string;
  amount: number;
  status: string;
  description: string | null;
  created_at: string;
};

export default function EarningsScreen() {
  const { session } = useAuth();
  const { spacing } = useZingoTheme();
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) {
      return;
    }
    let active = true;
    supabase
      .from("dh_rider_earnings_ledger")
      .select("id, entry_type, amount, status, description, created_at")
      .eq("rider_id", userId)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error: queryError }) => {
        if (!active) {
          return;
        }
        if (queryError) {
          setError(queryError.message);
        } else {
          setRows((data ?? []) as LedgerRow[]);
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session?.user.id]);

  return (
    <ZingoScrollScreen>
      <View style={{ gap: spacing["2xs"] }}>
        <ZingoText variant="eyebrow" tone="brand">
          Zingo Rider
        </ZingoText>
        <ZingoText variant="title1">Earnings ledger</ZingoText>
      </View>

      {loading ? <ZingoLoading /> : null}
      {error ? <ZingoNotice>{error}</ZingoNotice> : null}

      {!loading && !error && rows.length === 0 ? (
        <ZingoCard>
          <ZingoText variant="cardTitle">No ledger entries yet</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            Delivery earnings are created when an assigned rider completes a
            delivery.
          </ZingoText>
        </ZingoCard>
      ) : null}

      {rows.map((row) => (
        <ZingoCard key={row.id}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: spacing.xs,
            }}
          >
            <ZingoText variant="price" tone="content">
              ৳{Number(row.amount).toFixed(2)}
            </ZingoText>
            <ZingoBadge tone={row.status === "paid" ? "success" : "neutral"}>
              {row.status}
            </ZingoBadge>
          </View>
          <ZingoText variant="eyebrow" tone="brand">
            {row.entry_type.replace(/_/g, " ")}
          </ZingoText>
          <ZingoText variant="caption" tone="subtle">
            {new Date(row.created_at).toLocaleString()}
          </ZingoText>
          {row.description ? (
            <ZingoText variant="bodySmall" tone="muted">
              {row.description}
            </ZingoText>
          ) : null}
        </ZingoCard>
      ))}

      <ZingoText variant="caption" tone="subtle">
        Payout requests and withdrawal rails are not implemented in Phase 6A.
      </ZingoText>
    </ZingoScrollScreen>
  );
}
