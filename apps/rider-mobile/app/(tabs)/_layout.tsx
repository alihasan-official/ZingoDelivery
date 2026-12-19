import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Tabs, useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoHeaderLogo,
  ZingoLoading,
  ZingoRolePill,
  ZingoScreen,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";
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
    name: "available",
    title: "Orders",
    icon: "receipt-outline",
    activeIcon: "receipt",
  },
  {
    name: "active",
    title: "Active",
    icon: "navigate-outline",
    activeIcon: "navigate",
  },
  {
    name: "earnings",
    title: "Wallet",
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
  const { access, unreadCount } = useRider();
  const { colors } = useZingoTheme();
  const router = useRouter();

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
        headerShown: true,
        headerStyle: { backgroundColor: colors.brandForest },
        headerTintColor: colors.white,
        headerTitleAlign: "center",
        headerTitle: () => <ZingoHeaderLogo logoSrc={BRAND_LOGO} />,
        headerLeft: () => (
          <View style={{ marginLeft: 12 }}>
            <ZingoRolePill />
          </View>
        ),
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              unreadCount > 0
                ? `Notifications, ${unreadCount} unread`
                : "Notifications"
            }
            onPress={() => router.push("/notifications")}
            hitSlop={8}
            style={{
              marginRight: 12,
              width: 48,
              height: 48,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={unreadCount > 0 ? "notifications" : "notifications-outline"}
              size={22}
              color={colors.white}
            />
            {unreadCount > 0 ? (
              <View
                style={{
                  position: "absolute",
                  top: 2,
                  right: 0,
                  minWidth: 18,
                  height: 18,
                  paddingHorizontal: 4,
                  borderRadius: 9,
                  backgroundColor: "#FBBF24",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ZingoText
                  variant="caption"
                  style={{
                    color: "#0B3B24",
                    fontSize: 10,
                    fontWeight: "900",
                  }}
                >
                  {unreadCount > 9 ? "9+" : String(unreadCount)}
                </ZingoText>
              </View>
            ) : null}
          </Pressable>
        ),
        tabBarActiveTintColor: colors.brand700,
        tabBarInactiveTintColor: colors.subtle,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
        },
        tabBarItemStyle: { minHeight: 48, paddingVertical: 2 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
        tabBarIconStyle: { marginTop: 2 },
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
