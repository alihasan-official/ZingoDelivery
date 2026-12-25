import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { View } from "react-native";

import {
  ZingoHeaderLogo,
  ZingoLoading,
  ZingoRolePill,
  ZingoScreen,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";

type IconName = ComponentProps<typeof Ionicons>["name"];

const TABS: ReadonlyArray<{
  name: string;
  title: string;
  icon: IconName;
  activeIcon: IconName;
}> = [
  { name: "index", title: "Home", icon: "home-outline", activeIcon: "home" },
  {
    name: "shop",
    title: "Shop",
    icon: "storefront-outline",
    activeIcon: "storefront",
  },
  {
    name: "orders",
    title: "Orders",
    icon: "receipt-outline",
    activeIcon: "receipt",
  },
  {
    name: "addresses",
    title: "Addresses",
    icon: "location-outline",
    activeIcon: "location",
  },
  {
    name: "profile",
    title: "Profile",
    icon: "person-outline",
    activeIcon: "person",
  },
];

export default function TabsLayout() {
  const { session, loading } = useAuth();
  const { colors } = useZingoTheme();

  if (loading) {
    return (
      <ZingoScreen>
        <ZingoLoading />
      </ZingoScreen>
    );
  }

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: colors.brandForest },
        headerTintColor: colors.white,
        headerTitleAlign: "center",
        headerTitle: () => <ZingoHeaderLogo logoSrc={BRAND_LOGO} />,
        headerRight: () => (
          <View style={{ marginRight: 12 }}>
            <ZingoRolePill />
          </View>
        ),
        tabBarActiveTintColor: colors.brand700,
        tabBarInactiveTintColor: colors.placeholder,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.separator,
          borderTopWidth: 0.5,
        },
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: "600" },
        tabBarItemStyle: { minHeight: 48 },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons
                name={focused ? tab.activeIcon : tab.icon}
                size={size - 1}
                color={color}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
