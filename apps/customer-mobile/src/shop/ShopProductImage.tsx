import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import {
  Image,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useZingoTheme } from "@zingo/design-system/react-native";

export function ShopProductImage({
  uri,
  iconSize = 28,
  style,
}: {
  uri: string | null;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useZingoTheme();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  return (
    <View
      style={[
        {
          backgroundColor: colors.surface2,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        },
        style,
      ]}
    >
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={{ width: "100%", height: "100%" }}
          resizeMode="cover"
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Ionicons name="cube-outline" size={iconSize} color={colors.subtle} />
      )}
    </View>
  );
}
