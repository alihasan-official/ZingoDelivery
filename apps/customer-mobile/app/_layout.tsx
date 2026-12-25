import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ZINGO_MOBILE_COLORS } from "@zingo/design-system";
import { ZingoThemeProvider } from "@zingo/design-system/react-native";

import { AuthProvider } from "@/auth/AuthProvider";
import { CustomerProvider } from "@/customer/CustomerProvider";
import { ShopCartProvider } from "@/shop/CartProvider";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ZingoThemeProvider role="customer">
        <AuthProvider>
          <CustomerProvider>
            <ShopCartProvider>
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
                  name="product/[slug]"
                  options={{ headerShown: true, title: "Product" }}
                />
                <Stack.Screen
                  name="cart"
                  options={{ headerShown: true, title: "Cart" }}
                />
                <Stack.Screen
                  name="shop-checkout"
                  options={{ headerShown: true, title: "Checkout" }}
                />
                <Stack.Screen
                  name="shop-orders"
                  options={{ headerShown: true, title: "My shop orders" }}
                />
                <Stack.Screen
                  name="support"
                  options={{ headerShown: true, title: "Help & support" }}
                />
                <Stack.Screen name="sign-in" />
              </Stack>
            </ShopCartProvider>
          </CustomerProvider>
        </AuthProvider>
      </ZingoThemeProvider>
    </SafeAreaProvider>
  );
}
