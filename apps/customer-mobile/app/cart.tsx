import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import {
  ZingoButton,
  ZingoEmptyState,
  ZingoFlex,
  ZingoScreen,
  ZingoScrollScreen,
  ZingoStickyFooter,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import {
  IconCircleButton,
  ListSkeleton,
  ScreenTitle,
} from "@/components/customer-ui";
import { formatBdt } from "@/lib/format";
import { useShopCart } from "@/shop/CartProvider";
import {
  SHOP_BASE_DELIVERY_FEE,
  SHOP_PLATFORM_FEE,
} from "@/shop/pricing";
import { ShopProductImage } from "@/shop/ShopProductImage";
import { ShopQuantityStepper } from "@/shop/ShopQuantityStepper";

export default function CartScreen() {
  const router = useRouter();
  const { colors } = useZingoTheme();
  const {
    items,
    isReady,
    itemCount,
    subtotal,
    setQuantity,
    remove,
    clear,
    refresh,
  } = useShopCart();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  function confirmClear() {
    Alert.alert("Clear cart?", "This removes all items from your cart.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear", style: "destructive", onPress: () => clear() },
    ]);
  }

  if (!isReady) {
    return (
      <ZingoScreen>
        <View style={{ padding: 16 }}>
          <ListSkeleton count={2} />
        </View>
      </ZingoScreen>
    );
  }

  if (items.length === 0) {
    return (
      <ZingoScreen>
        <ZingoScrollScreen
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
        >
          <ZingoEmptyState
            title="Your cart is empty"
            body="Browse groceries and household essentials in the Shop tab, then come back here to check out."
            icon={
              <Ionicons
                name="cart-outline"
                size={26}
                color={colors.brand700}
              />
            }
            action={
              <ZingoButton
                title="Browse shop"
                onPress={() => router.replace("/(tabs)/shop")}
              />
            }
          />
        </ZingoScrollScreen>
      </ZingoScreen>
    );
  }

  return (
    <ZingoScreen>
      <ZingoScrollScreen
        refreshing={refreshing}
        onRefresh={() => void onRefresh()}
        contentContainerStyle={{ paddingTop: 12, paddingBottom: 24, gap: 12 }}
      >
        <ScreenTitle
          eyebrow="Shop"
          title={`Cart (${itemCount})`}
          subtitle="Review your items before checkout."
        />

        {items.map((line) => (
          <ZingoFlex
            key={line.id}
            direction="column"
            spacing={10}
            style={{
              backgroundColor: colors.surface,
              borderRadius: 18,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.line,
              padding: 12,
            }}
          >
            <ZingoFlex direction="row" spacing={12} alignItems="flex-start">
              <ShopProductImage
                uri={line.imageUrl}
                iconSize={22}
                style={{ width: 64, height: 64, borderRadius: 14 }}
              />
              <ZingoFlex
                direction="column"
                spacing={2}
                style={{ flex: 1, minWidth: 0 }}
              >
                <ZingoText
                  variant="body"
                  numberOfLines={2}
                  style={{ fontWeight: "600" }}
                >
                  {line.name}
                </ZingoText>
                <ZingoText variant="caption" tone="subtle" numberOfLines={1}>
                  {line.unitLabel || "Each"} · {formatBdt(line.price)} each
                </ZingoText>
                <ZingoText
                  variant="caption"
                  tone="muted"
                  style={{ fontWeight: "600" }}
                >
                  {formatBdt(line.price * line.quantity)}
                </ZingoText>
              </ZingoFlex>
              <IconCircleButton
                icon="trash-outline"
                tint="danger"
                accessibilityLabel={`Remove ${line.name} from cart`}
                onPress={() => remove(line.id)}
              />
            </ZingoFlex>

            <ZingoFlex
              direction="row"
              spacing={10}
              alignItems="center"
              justifyContent="space-between"
            >
              <ShopQuantityStepper
                quantity={line.quantity}
                max={line.maxStock}
                onChange={(next) => setQuantity(line.id, next)}
              />
              {line.quantity >= line.maxStock ? (
                <ZingoText variant="caption" tone="warning">
                  Max available
                </ZingoText>
              ) : null}
            </ZingoFlex>
          </ZingoFlex>
        ))}

        <ZingoFlex
          direction="column"
          spacing={8}
          style={{
            backgroundColor: colors.surface,
            borderRadius: 18,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.line,
            padding: 14,
          }}
        >
          <ZingoFlex
            direction="row"
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoText variant="bodySmall" tone="muted">
              Subtotal
            </ZingoText>
            <ZingoText variant="body" style={{ fontWeight: "600" }}>
              {formatBdt(subtotal)}
            </ZingoText>
          </ZingoFlex>
          <ZingoFlex
            direction="row"
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoText variant="bodySmall" tone="muted">
              Delivery fee
            </ZingoText>
            <ZingoText variant="bodySmall" tone="muted">
              from {formatBdt(SHOP_BASE_DELIVERY_FEE)}
            </ZingoText>
          </ZingoFlex>
          <ZingoFlex
            direction="row"
            alignItems="center"
            justifyContent="space-between"
          >
            <ZingoText variant="bodySmall" tone="muted">
              Platform fee
            </ZingoText>
            <ZingoText variant="bodySmall" tone="muted">
              {formatBdt(SHOP_PLATFORM_FEE)}
            </ZingoText>
          </ZingoFlex>
          <View
            style={{
              height: StyleSheet.hairlineWidth,
              backgroundColor: colors.separator,
            }}
          />
          <ZingoText variant="caption" tone="subtle">
            Delivery is free when your order reaches your zone minimum. The
            final total is shown at checkout.
          </ZingoText>
        </ZingoFlex>

        <ZingoButton
          title="Continue shopping"
          variant="ghost"
          onPress={() => router.replace("/(tabs)/shop")}
        />
        <ZingoButton
          title="Clear cart"
          variant="link"
          onPress={confirmClear}
        />
      </ZingoScrollScreen>

      <ZingoStickyFooter hint="Pay cash when your order arrives">
        <ZingoButton
          title={`Checkout · ${formatBdt(subtotal)} + delivery`}
          onPress={() => router.push("/shop-checkout")}
        />
      </ZingoStickyFooter>
    </ZingoScreen>
  );
}
