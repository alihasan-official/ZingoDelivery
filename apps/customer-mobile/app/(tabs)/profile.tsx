import { View } from "react-native";

import {
  ZingoBrandBanner,
  ZingoButton,
  ZingoCard,
  ZingoLabelValue,
  ZingoScrollScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";
import { APP_IDENTITY } from "@/config";

export default function ProfileScreen() {
  const { session, signOut } = useAuth();
  const { spacing } = useZingoTheme();

  return (
    <ZingoScrollScreen>
      <ZingoBrandBanner
        logoSrc={BRAND_LOGO}
        title="Your account"
        subtitle="Zingo Customer profile and session details."
      />

      <ZingoCard>
        <ZingoText variant="cardTitle">Signed in as</ZingoText>
        <ZingoLabelValue
          label="Account"
          value={
            session?.user.email ?? session?.user.phone ?? session?.user.id ?? "—"
          }
        />
        <View style={{ marginTop: spacing.xs }}>
          <ZingoLabelValue label="App" value={APP_IDENTITY.appName} />
        </View>
        <View style={{ marginTop: spacing.xs }}>
          <ZingoLabelValue
            label="Android package"
            value={APP_IDENTITY.androidPackage}
          />
        </View>
      </ZingoCard>

      <ZingoButton
        title="Sign out"
        variant="danger"
        onPress={() => void signOut()}
      />
    </ZingoScrollScreen>
  );
}
