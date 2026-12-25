import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

import {
  ZingoBadge,
  ZingoFlex,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { formatBdt } from "@/lib/format";

import { useShopCart } from "./CartProvider";
import { ShopProductImage } from "./ShopProductImage";
import { ShopQuantityStepper } from "./ShopQuantityStepper";
import type { ShopProduct } from "./types";

export function ShopProductCard({
  product,
  onOpen,
  style,
}: {
  product: ShopProduct;
  onOpen: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useZingoTheme();
  const { addItem, quantityOf, setQuantity } = useShopCart();
  const quantity = quantityOf(product.id);
  const outOfStock =
    product.available_stock <= 0 || product.status === "out_of_stock";

  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: 18,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.line,
          overflow: "hidden",
        },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${product.name}, ${formatBdt(product.selling_price)}${outOfStock ? ", out of stock" : ""}`}
        onPress={onOpen}
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
      >
        <View>
          <ShopProductImage
            uri={product.image_url}
            iconSize={30}
            style={{ width: "100%", aspectRatio: 1 }}
          />
          {outOfStock ? (
            <View style={{ position: "absolute", top: 8, left: 8 }}>
              <ZingoBadge tone="neutral">Out of stock</ZingoBadge>
            </View>
          ) : null}
        </View>
        <ZingoFlex direction="column" spacing={2} style={{ paddingHorizontal: 10, paddingTop: 10 }}>
          <ZingoText
            variant="bodySmall"
            numberOfLines={2}
            style={{ fontWeight: "600", minHeight: 38 }}
          >
            {product.name}
          </ZingoText>
          <ZingoText variant="caption" tone="subtle" numberOfLines={1}>
            {product.unit_label || "Each"}
          </ZingoText>
        </ZingoFlex>
      </Pressable>

      <ZingoFlex
        direction="row"
        spacing={6}
        alignItems="center"
        justifyContent="space-between"
        style={{
          paddingHorizontal: 10,
          paddingBottom: 10,
          paddingTop: 6,
        }}
      >
        <ZingoText
          variant="body"
          numberOfLines={1}
          style={{ fontWeight: "700", flexShrink: 1 }}
        >
          {formatBdt(product.selling_price)}
        </ZingoText>
        {outOfStock ? null : quantity > 0 ? (
          <ShopQuantityStepper
            size="sm"
            quantity={quantity}
            max={product.available_stock}
            onChange={(next) => setQuantity(product.id, next)}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add ${product.name} to cart`}
            hitSlop={4}
            onPress={() => addItem(product, 1)}
            style={({ pressed }) => ({
              width: 34,
              height: 34,
              borderRadius: 10,
              backgroundColor: colors.brand700,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Ionicons name="add" size={20} color={colors.white} />
          </Pressable>
        )}
      </ZingoFlex>
    </View>
  );
}
