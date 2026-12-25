import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoEmptyState,
  ZingoFlex,
  ZingoNotice,
  ZingoScreen,
  ZingoScrollScreen,
  ZingoStickyFooter,
  ZingoText,
  useIsTablet,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { ListSkeleton } from "@/components/customer-ui";
import { errorMessage } from "@/lib/errors";
import { formatBdt } from "@/lib/format";
import { loadShopProductBySlug } from "@/shop/api";
import { useShopCart } from "@/shop/CartProvider";
import { ShopProductImage } from "@/shop/ShopProductImage";
import { ShopQuantityStepper } from "@/shop/ShopQuantityStepper";
import type { ShopProduct } from "@/shop/types";

export default function ProductScreen() {
  const params = useLocalSearchParams<{ slug?: string | string[] }>();
  const slug = Array.isArray(params.slug)
    ? (params.slug[0] ?? "")
    : (params.slug ?? "");
  const router = useRouter();
  const { colors } = useZingoTheme();
  const isTablet = useIsTablet();
  const { addItem, itemCount, subtotal, isReady } = useShopCart();

  const [product, setProduct] = useState<ShopProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  const load = useCallback(async () => {
    if (!slug) {
      setLoading(false);
      setError("Product not found.");
      return;
    }
    setLoading(true);
    setError(null);
    setAdded(false);
    try {
      const row = await loadShopProductBySlug(slug);
      setProduct(row);
      if (!row) {
        setError("This product is no longer available.");
      }
      setQuantity(1);
    } catch (caught) {
      setProduct(null);
      setError(errorMessage(caught, "Couldn't load this product."));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <ZingoScreen>
        <View style={{ padding: 16 }}>
          <ListSkeleton count={2} />
        </View>
      </ZingoScreen>
    );
  }

  if (!product || error) {
    return (
      <ZingoScreen>
        <ZingoScrollScreen>
          <ZingoEmptyState
            title="Product unavailable"
            body={error ?? "This product could not be found."}
            icon={
              <Ionicons
                name="cube-outline"
                size={26}
                color={colors.brand700}
              />
            }
            action={
              <ZingoButton
                title="Try again"
                variant="secondary"
                onPress={() => void load()}
              />
            }
          />
        </ZingoScrollScreen>
      </ZingoScreen>
    );
  }

  const outOfStock =
    product.available_stock <= 0 || product.status === "out_of_stock";

  return (
    <ZingoScreen>
      <ZingoScrollScreen
        contentContainerStyle={{ paddingTop: 12, paddingBottom: 24, gap: 16 }}
      >
        <ShopProductImage
          uri={product.image_url}
          iconSize={44}
          style={{
            width: "100%",
            height: isTablet ? 320 : 230,
            borderRadius: 24,
          }}
        />

        <ZingoFlex direction="column" spacing={6}>
          {product.category_name ? (
            <ZingoBadge tone="brand">{product.category_name}</ZingoBadge>
          ) : null}
          <ZingoText variant="title1">{product.name}</ZingoText>
          <ZingoText variant="caption" tone="muted">
            {product.unit_label || "Each"}
          </ZingoText>
        </ZingoFlex>

        <ZingoFlex
          direction="row"
          spacing={10}
          alignItems="center"
          justifyContent="space-between"
        >
          <ZingoText variant="title2">
            {formatBdt(product.selling_price)}
          </ZingoText>
          <ZingoBadge
            tone={
              outOfStock
                ? "danger"
                : product.available_stock <= 5
                  ? "warning"
                  : "success"
            }
          >
            {outOfStock
              ? "Out of stock"
              : product.available_stock <= 5
                ? `Only ${product.available_stock} left`
                : "In stock"}
          </ZingoBadge>
        </ZingoFlex>

        {product.description?.trim() ? (
          <ZingoFlex direction="column" spacing={6}>
            <ZingoText variant="eyebrow" tone="muted">
              DETAILS
            </ZingoText>
            <ZingoText
              variant="bodySmall"
              tone="muted"
              style={{ lineHeight: 21 }}
            >
              {product.description.trim()}
            </ZingoText>
          </ZingoFlex>
        ) : null}

        {!outOfStock ? (
          <ZingoFlex
            direction="row"
            spacing={12}
            alignItems="center"
            justifyContent="space-between"
            style={{
              backgroundColor: colors.surface,
              borderRadius: 16,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.line,
              padding: 14,
            }}
          >
            <ZingoFlex direction="column" spacing={2}>
              <ZingoText variant="body" style={{ fontWeight: "600" }}>
                Quantity
              </ZingoText>
              <ZingoText variant="caption" tone="subtle">
                {product.available_stock} available
              </ZingoText>
            </ZingoFlex>
            <ShopQuantityStepper
              quantity={quantity}
              max={product.available_stock}
              onChange={setQuantity}
            />
          </ZingoFlex>
        ) : (
          <ZingoNotice tone="info">
            This product is out of stock right now. Check back soon.
          </ZingoNotice>
        )}

        {added && !outOfStock ? (
          <ZingoNotice tone="success">
            {`${quantity} × ${product.name} added to your cart.`}
          </ZingoNotice>
        ) : null}

        {itemCount > 0 ? (
          <ZingoButton
            title={`View cart · ${itemCount} ${itemCount === 1 ? "item" : "items"} · ${formatBdt(subtotal)}`}
            variant="secondary"
            onPress={() => router.push("/cart")}
          />
        ) : null}
      </ZingoScrollScreen>

      {!outOfStock ? (
        <ZingoStickyFooter hint="Cash on delivery · Pay the rider when your order arrives">
          <ZingoButton
            title={`Add to cart · ${formatBdt(product.selling_price * quantity)}`}
            loading={!isReady}
            disabled={!isReady}
            onPress={() => {
              addItem(product, quantity);
              setAdded(true);
            }}
          />
        </ZingoStickyFooter>
      ) : null}
    </ZingoScreen>
  );
}
