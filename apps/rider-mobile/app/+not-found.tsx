import { useRouter } from "expo-router";

import {
  ZingoButton,
  ZingoCard,
  ZingoScrollScreen,
  ZingoText,
} from "@zingo/design-system/react-native";

export default function NotFoundScreen() {
  const router = useRouter();

  return (
    <ZingoScrollScreen contentContainerStyle={{ justifyContent: "center" }}>
      <ZingoCard>
        <ZingoText variant="eyebrow" tone="brand">
          Zingo Rider
        </ZingoText>
        <ZingoText variant="title1">Page not found</ZingoText>
        <ZingoText variant="bodySmall" tone="muted">
          The page you opened is not part of this app yet.
        </ZingoText>
      </ZingoCard>
      <ZingoButton title="Go to duty screen" onPress={() => router.replace("/")} />
    </ZingoScrollScreen>
  );
}
