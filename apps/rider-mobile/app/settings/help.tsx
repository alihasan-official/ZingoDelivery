import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { Linking, View } from "react-native";

import {
  ZingoButton,
  ZingoFlex,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { Card, PillButton, ScreenScroll, SectionTitle } from "@/components/ui";
import { APP_IDENTITY, RIDER_SUPPORT_WHATSAPP_URL } from "@/config";
import { useRider } from "@/rider/RiderProvider";

const STEPS: ReadonlyArray<{ step: string; title: string; body: string }> = [
  {
    step: "1",
    title: "Go online",
    body: "Switch on duty from Home, Orders or Map. Nearby orders are offered only while you are online.",
  },
  {
    step: "2",
    title: "Claim a nearby order",
    body: "Orders placed near your GPS position appear in the Available tab. Claiming reserves the order for you.",
  },
  {
    step: "3",
    title: "Collect & confirm pickup",
    body: "Tick every item as you collect it, then hold to confirm pickup once the store marks the order ready.",
  },
  {
    step: "4",
    title: "Deliver & collect cash",
    body: "Collect the COD amount shown, confirm you have the cash, then hold to complete the delivery.",
  },
];

export default function HelpScreen() {
  const { colors } = useZingoTheme();
  const { showToast } = useRider();
  const router = useRouter();
  const version = Constants.expoConfig?.version ?? "0.4.0";

  function openSupport() {
    if (!RIDER_SUPPORT_WHATSAPP_URL) {
      showToast(
        "info",
        "Support WhatsApp is not configured in this build. Contact the Zingo admin team from the rider group.",
      );
      return;
    }
    void Linking.openURL(RIDER_SUPPORT_WHATSAPP_URL).catch(() => {
      showToast("error", "WhatsApp could not be opened on this device.");
    });
  }

  return (
    <ScreenScroll contentStyle={{ gap: 10, paddingBottom: 32 }}>
      <SectionTitle
        title="How nearby orders work"
        subtitle="From going online to completing a delivery"
      />
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {STEPS.map((item, index) => (
          <ZingoFlex
            key={item.step}
            direction="row"
            spacing={10}
            alignItems="flex-start"
            style={{
              paddingHorizontal: 8,
              paddingVertical: 9,
              borderTopWidth: index === 0 ? 0 : 1,
              borderTopColor: colors.line,
            }}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: colors.brand50,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ZingoText
                variant="label"
                style={{ color: colors.brand700, fontWeight: "900", fontSize: 12 }}
              >
                {item.step}
              </ZingoText>
            </View>
            <ZingoFlex direction="column" spacing={1} style={{ flex: 1 }}>
              <ZingoText variant="body" style={{ fontWeight: "800", fontSize: 13.5 }}>
                {item.title}
              </ZingoText>
              <ZingoText variant="caption" tone="muted">
                {item.body}
              </ZingoText>
            </ZingoFlex>
          </ZingoFlex>
        ))}
      </Card>

      <SectionTitle
        title="Need help?"
        subtitle="Reach the Zingo rider desk"
      />
      <Card style={{ gap: 8 }}>
        <ZingoText variant="caption" tone="muted">
          For delivery issues, use &quot;Report a delivery issue&quot; inside an
          active order so the admin team gets the order details automatically.
        </ZingoText>
        <ZingoButton
          title="Contact rider support on WhatsApp"
          variant="secondary"
          onPress={openSupport}
        />
        <PillButton
          label="View active deliveries"
          icon="navigate-outline"
          tone="brand"
          onPress={() =>
            router.push({
              pathname: "/(tabs)/orders",
              params: { tab: "active" },
            })
          }
        />
      </Card>

      <Card style={{ gap: 4 }}>
        <ZingoText variant="eyebrow" tone="muted">
          APP INFO
        </ZingoText>
        <ZingoText variant="bodySmall" tone="muted">
          {APP_IDENTITY.appName} v{version} · {APP_IDENTITY.brandName}
        </ZingoText>
        <ZingoText variant="caption" tone="subtle">
          Live orders sync from the ZingoDelivery backend for Chittagong.
        </ZingoText>
      </Card>
    </ScreenScroll>
  );
}
