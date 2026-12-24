import { useRouter } from "expo-router";
import { View } from "react-native";

import {
  DH_ORDER_STATUS_LABELS,
  DH_ORDER_STATUSES,
} from "@zingodelivery/domain";
import {
  ZingoBadge,
  ZingoBrandBanner,
  ZingoButton,
  ZingoCard,
  ZingoScrollScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";

export default function HomeScreen() {
  const { session } = useAuth();
  const router = useRouter();
  const { spacing } = useZingoTheme();
  const name = session?.user.email ?? session?.user.phone ?? "customer";

  return (
    <ZingoScrollScreen>
      <ZingoBrandBanner
        logoSrc={BRAND_LOGO}
        title={`Hello, ${name}`}
        subtitle="Send and track local deliveries across Chittagong with cash on delivery."
      />

      <ZingoCard>
        <ZingoText variant="eyebrow" tone="brand">
          Shared order lifecycle
        </ZingoText>
        <ZingoText variant="cardTitle">What happens to your delivery</ZingoText>
        <View
          style={{
            gap: spacing.sm,
            marginTop: spacing["2xs"],
          }}
        >
          {DH_ORDER_STATUSES.map((status) => (
            <View
              key={status}
              style={{
                flexDirection: "row",
                alignItems: "center",
                flexWrap: "wrap",
                gap: spacing.xs,
              }}
            >
              <ZingoBadge tone="brand">{status}</ZingoBadge>
              <ZingoText variant="bodySmall" tone="muted" style={{ flex: 1 }}>
                {DH_ORDER_STATUS_LABELS[status]}
              </ZingoText>
            </View>
          ))}
        </View>
      </ZingoCard>

      <ZingoCard>
        <ZingoText variant="cardTitle">Phase 6A shell</ZingoText>
        <ZingoText variant="bodySmall" tone="muted">
          This Zingo Customer app is connected to the shared backend. Order
          creation, address picker, live tracking and payment screens are not
          implemented yet.
        </ZingoText>
      </ZingoCard>

      <ZingoButton
        title="View my delivery orders"
        onPress={() => router.push("/orders")}
      />
    </ZingoScrollScreen>
  );
}
