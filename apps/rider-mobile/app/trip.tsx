import { View } from "react-native";

import { useZingoTheme } from "@zingo/design-system/react-native";

import { ActiveTripPanel } from "@/components/ActiveTripPanel";

export default function ActiveTripScreen() {
  const { colors } = useZingoTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ActiveTripPanel />
    </View>
  );
}
