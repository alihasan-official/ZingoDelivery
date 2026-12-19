import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ZINGO_MOBILE_COLORS } from "@zingo/design-system";
import { ZingoThemeProvider } from "@zingo/design-system/react-native";

import { AuthProvider } from "@/auth/AuthProvider";
import { NotificationRouter } from "@/components/NotificationRouter";
import { NewOfferSheet } from "@/components/NewOfferSheet";
import { ToastHost } from "@/components/ToastHost";
import { RiderProvider } from "@/rider/RiderProvider";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ZingoThemeProvider role="rider">
        <AuthProvider>
          <RiderProvider>
            <StatusBar style="dark" />
            <Stack
              screenOptions={{
                headerShown: false,
                headerStyle: {
                  backgroundColor: ZINGO_MOBILE_COLORS.brandForest,
                },
                headerTintColor: ZINGO_MOBILE_COLORS.white,
                headerTitleStyle: { fontWeight: "700" },
                contentStyle: {
                  backgroundColor: ZINGO_MOBILE_COLORS.canvas,
                },
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen
                name="orders/[id]"
                options={{ headerShown: true, title: "Delivery details" }}
              />
              <Stack.Screen
                name="notifications"
                options={{ headerShown: true, title: "Notifications" }}
              />
              <Stack.Screen name="sign-in" />
              <Stack.Screen name="+not-found" />
            </Stack>
            <ToastHost />
            <NotificationRouter />
            <NewOfferSheet />
          </RiderProvider>
        </AuthProvider>
      </ZingoThemeProvider>
    </SafeAreaProvider>
  );
}
