import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { ZINGO_MOBILE_COLORS } from "@zingo/design-system";
import { ZingoThemeProvider } from "@zingo/design-system/react-native";

import { AuthProvider } from "@/auth/AuthProvider";

export default function RootLayout() {
  return (
    <ZingoThemeProvider role="customer">
      <AuthProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            headerStyle: { backgroundColor: ZINGO_MOBILE_COLORS.brandForest },
            headerTintColor: ZINGO_MOBILE_COLORS.white,
            headerTitleStyle: { fontWeight: "700" },
            contentStyle: { backgroundColor: ZINGO_MOBILE_COLORS.canvas },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="orders/[id]"
            options={{ headerShown: true, title: "Delivery details" }}
          />
          <Stack.Screen name="sign-in" />
        </Stack>
      </AuthProvider>
    </ZingoThemeProvider>
  );
}
