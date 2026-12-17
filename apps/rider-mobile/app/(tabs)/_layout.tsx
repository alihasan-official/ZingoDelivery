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
  {
    name: "index",
    title: "Duty",
    icon: "power-outline",
    activeIcon: "power",
  },
  {
    name: "available",
    title: "Available",
    icon: "bicycle-outline",
    activeIcon: "bicycle",
  },
  {
    name: "active",
    title: "Active",
    icon: "navigate-outline",
    activeIcon: "navigate",
  },
  {
    name: "earnings",
    title: "Earnings",
    icon: "wallet-outline",
    activeIcon: "wallet",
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
        tabBarInactiveTintColor: colors.subtle,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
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
                size={size}
                color={color}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
