import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { AuthProvider } from "@/auth/AuthProvider";

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="orders/[id]"
          options={{ headerShown: true, title: "Delivery details" }}
        />
        <Stack.Screen name="sign-in" />
      </Stack>
    </AuthProvider>
  );
}
