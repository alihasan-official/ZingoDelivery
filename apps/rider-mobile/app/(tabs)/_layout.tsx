import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Tabs } from "expo-router";
import type { ComponentProps } from "react";

import {
  ZingoLoading,
  ZingoScreen,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { AccessGate } from "@/components/AccessGate";
import { useRider } from "@/rider/RiderProvider";

type IconName = ComponentProps<typeof Ionicons>["name"];

const TABS: ReadonlyArray<{
  name: string;
  title: string;
  icon: IconName;
  activeIcon: IconName;
}> = [
  {
    name: "index",
    title: "Home",
    icon: "home-outline",
    activeIcon: "home",
  },
  {
    name: "map",
    title: "Map",
    icon: "map-outline",
    activeIcon: "map",
  },
  {
    name: "orders",
    title: "Orders",
    icon: "receipt-outline",
    activeIcon: "receipt",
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
  const { access } = useRider();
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

  if (access !== "ready") {
    return <AccessGate />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand700,
        tabBarInactiveTintColor: colors.placeholder,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.separator,
          borderTopWidth: 0.5,
        },
        tabBarItemStyle: { minHeight: 48 },
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: "600",
          letterSpacing: 0.1,
        },
        tabBarIconStyle: { marginTop: 1 },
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
