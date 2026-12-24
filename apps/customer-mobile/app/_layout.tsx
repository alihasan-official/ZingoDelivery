import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ZINGO_MOBILE_COLORS } from "@zingo/design-system";
import { ZingoThemeProvider } from "@zingo/design-system/react-native";

import { AuthProvider } from "@/auth/AuthProvider";
import { CustomerProvider } from "@/customer/CustomerProvider";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ZingoThemeProvider role="customer">
        <AuthProvider>
          <CustomerProvider>
            <StatusBar style="dark" />
            <Stack
              screenOptions={{
                headerShown: false,
                headerStyle: {
                  backgroundColor: ZINGO_MOBILE_COLORS.surface,
                },
                headerTintColor: ZINGO_MOBILE_COLORS.brand700,
                headerTitleStyle: {
                  fontWeight: "600",
                  fontSize: 17,
                  color: ZINGO_MOBILE_COLORS.content,
                },
                headerShadowVisible: false,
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
                name="new-delivery"
                options={{ headerShown: true, title: "New delivery" }}
              />
              <Stack.Screen
                name="support"
                options={{ headerShown: true, title: "Help & support" }}
              />
              <Stack.Screen name="sign-in" />
            </Stack>
          </CustomerProvider>
        </AuthProvider>
      </ZingoThemeProvider>
    </SafeAreaProvider>
  );
}
