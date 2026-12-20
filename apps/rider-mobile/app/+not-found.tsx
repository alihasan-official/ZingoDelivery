import { useRouter } from "expo-router";
import { View } from "react-native";

import {
  ZingoButton,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { Card, ScreenScroll } from "@/components/ui";

export default function NotFoundScreen() {
  const router = useRouter();
  const { colors } = useZingoTheme();

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenScroll contentStyle={{ flexGrow: 1, justifyContent: "center" }}>
        <Card style={{ gap: 8 }}>
          <ZingoText variant="eyebrow" tone="brand">
            ZingoDelivery Rider
          </ZingoText>
          <ZingoText variant="title2">Page not found</ZingoText>
          <ZingoText variant="bodySmall" tone="muted">
            The page you opened is not part of this app yet.
          </ZingoText>
        </Card>
        <ZingoButton
          title="Go to duty screen"
          onPress={() => router.replace("/")}
        />
      </ScreenScroll>
    </View>
  );
}
