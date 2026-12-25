import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";

import {
  ZingoButton,
  ZingoEmptyState,
  ZingoFlex,
  ZingoInput,
  ZingoNotice,
  ZingoSectionHeader,
  ZingoText,
  useIsTablet,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import {
  ListSkeleton,
  ScreenTitle,
} from "@/components/customer-ui";
import { errorMessage } from "@/lib/errors";
import { formatBdt } from "@/lib/format";
import {
  loadShopCategories,
  loadShopProducts,
  shopCategoryLineageIds,
  topLevelShopCategories,
} from "@/shop/api";
import { useShopCart } from "@/shop/CartProvider";
import { ShopProductCard } from "@/shop/ShopProductCard";
import type { ShopCategory, ShopProduct } from "@/shop/types";

const GRID_GAP = 12;
const PAGE_SIZE_PHONE = 12;
const PAGE_SIZE_TABLET = 24;

function ShopHeader({
  categories,
  categoryId,
  onSelectCategory,
  searchText,
  onChangeSearchText,
  onOpenOrders,
  heading,
  subtitle,
}: {
  categories: ShopCategory[];
  categoryId: string | null;
  onSelectCategory: (next: string | null) => void;
  searchText: string;
  onChangeSearchText: (next: string) => void;
  onOpenOrders: () => void;
  heading: string;
  subtitle: string;
}) {
  const { colors } = useZingoTheme();

  return (
    <ZingoFlex direction="column" spacing={12}>
      <ScreenTitle
        eyebrow="Zingo store"
        title="Shop"
        subtitle="Groceries and household essentials, delivered to your door."
        right={
          <ZingoButton
            title="My orders"
            variant="ghost"
            size="sm"
            onPress={onOpenOrders}
          />
        }
      />

      <ZingoInput
        placeholder="Search products or categories"
        value={searchText}
        onChangeText={onChangeSearchText}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel="Search shop products"
      />

      {categories.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingRight: 8 }}
        >
          {[{ id: null, name: "All" } as const, ...categories].map((category) => {
            const selected = category.id === categoryId;
            return (
              <Pressable
                key={category.id ?? "all"}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Filter by ${category.name}`}
                onPress={() => onSelectCategory(category.id)}
                style={({ pressed }) => ({
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: selected ? colors.brand700 : colors.line,
                  backgroundColor: selected ? colors.brand700 : colors.surface,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <ZingoText
                  variant="caption"
                  style={{
                    fontWeight: "600",
                    color: selected ? colors.white : colors.content,
                  }}
                >
                  {category.name}
                </ZingoText>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <ZingoSectionHeader title={heading} subtitle={subtitle} />
    </ZingoFlex>
  );
}

export default function ShopScreen() {
  const router = useRouter();
  const { colors } = useZingoTheme();
  const isTablet = useIsTablet();
  const { width } = useWindowDimensions();
  const { itemCount, subtotal, isReady: cartReady } = useShopCart();

  const columns = isTablet ? 4 : 2;
  const pageSize = isTablet ? PAGE_SIZE_TABLET : PAGE_SIZE_PHONE;
  const gridWidth = Math.max(0, width - 32);
  const cardWidth = Math.max(
    120,
    Math.floor((gridWidth - GRID_GAP * (columns - 1)) / columns),
  );

  const [categories, setCategories] = useState<ShopCategory[]>([]);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const loadingMoreRef = useRef(false);

  const chipCategories = useMemo(
    () => topLevelShopCategories(categories),
    [categories],
  );

  useEffect(() => {
    const timer = setTimeout(() => setQuery(searchText.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    let active = true;
    loadShopCategories()
      .then((rows) => {
        if (active) {
          setCategories(rows);
        }
      })
      .catch(() => {
        // Category chips are optional; the full catalog still loads.
      });
    return () => {
      active = false;
    };
  }, []);

  const categoryIds = useMemo(() => {
    if (!categoryId) {
      return undefined;
    }
    const exists = categories.some((category) => category.id === categoryId);
    return exists ? shopCategoryLineageIds(categories, categoryId) : [];
  }, [categories, categoryId]);

  const fetchFirstPage = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      const seq = ++requestSeq.current;
      if (mode === "refresh") {
        setRefreshing(true);
      } else {
        setProducts([]);
        setHasMore(false);
        setLoading(true);
      }
      setError(null);
      try {
        const result = await loadShopProducts({
          categoryIds,
          query,
          page: 1,
          pageSize,
        });
        if (seq !== requestSeq.current) {
          return;
        }
        setProducts(result.products);
        setHasMore(result.hasMore);
        setPage(1);
      } catch (caught) {
        if (seq !== requestSeq.current) {
          return;
        }
        if (mode === "initial") {
          setProducts([]);
          setHasMore(false);
        }
        setError(errorMessage(caught, "Couldn't load products."));
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [categoryIds, pageSize, query],
  );

  useEffect(() => {
    void fetchFirstPage("initial");
  }, [fetchFirstPage]);

  const onLoadMore = useCallback(async () => {
    if (loadingMoreRef.current || loading || refreshing || !hasMore) {
      return;
    }
    const seq = requestSeq.current;
    const nextPage = page + 1;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await loadShopProducts({
        categoryIds,
        query,
        page: nextPage,
        pageSize,
      });
      if (seq !== requestSeq.current) {
        return;
      }
      setProducts((previous) => [...previous, ...result.products]);
      setPage(nextPage);
      setHasMore(result.hasMore);
    } catch (caught) {
      if (seq === requestSeq.current) {
        setError(errorMessage(caught, "Couldn't load more products."));
      }
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [categoryIds, hasMore, loading, page, pageSize, query, refreshing]);

  const selectedCategory = categories.find(
    (category) => category.id === categoryId,
  );
  const heading = query
    ? `Results for “${query}”`
    : (selectedCategory?.name ?? "All products");
  const subtitle = loading
    ? "Loading products…"
    : `${products.length}${hasMore ? "+" : ""} ${
        products.length === 1 ? "product" : "products"
      }`;

  const header = (
    <ShopHeader
      categories={chipCategories}
      categoryId={categoryId}
      onSelectCategory={setCategoryId}
      searchText={searchText}
      onChangeSearchText={setSearchText}
      onOpenOrders={() => router.push("/shop-orders")}
      heading={heading}
      subtitle={subtitle}
    />
  );

  const empty = loading ? (
    <View style={{ paddingTop: 8 }}>
      <ListSkeleton count={3} />
    </View>
  ) : error ? (
    <ZingoEmptyState
      title="Couldn't load the shop"
      body={error}
      icon={
        <Ionicons name="cloud-offline-outline" size={26} color={colors.brand700} />
      }
      action={
        <ZingoButton
          title="Try again"
          variant="secondary"
          onPress={() => void fetchFirstPage("initial")}
        />
      }
    />
  ) : (
    <ZingoEmptyState
      title={query ? "No products found" : "No products available"}
      body={
        query
          ? `Nothing matches “${query}”. Try a different search or category.`
          : "New products will appear here as soon as they're in stock."
      }
      icon={<Ionicons name="storefront-outline" size={26} color={colors.brand700} />}
      action={
        query || categoryId ? (
          <ZingoButton
            title="Clear filters"
            variant="secondary"
            onPress={() => {
              setSearchText("");
              setQuery("");
              setCategoryId(null);
            }}
          />
        ) : undefined
      }
    />
  );

  const footer =
    products.length === 0 ? null : (
      <ZingoFlex direction="column" spacing={10} style={{ paddingTop: 16 }}>
        {error ? <ZingoNotice>{error}</ZingoNotice> : null}
        {loadingMore ? (
          <ZingoFlex direction="row" spacing={8} alignItems="center" justifyContent="center">
            <ActivityIndicator size="small" color={colors.brand700} />
            <ZingoText variant="caption" tone="muted">
              Loading more products…
            </ZingoText>
          </ZingoFlex>
        ) : hasMore ? (
          <ZingoButton
            title="Load more products"
            variant="secondary"
            onPress={() => void onLoadMore()}
          />
        ) : null}
      </ZingoFlex>
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <FlatList
        key={`shop-grid-${columns}`}
        style={{ flex: 1 }}
        data={products}
        keyExtractor={(item) => item.id}
        numColumns={columns}
        columnWrapperStyle={{ gap: GRID_GAP }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: 24,
          gap: GRID_GAP,
        }}
        ListHeaderComponent={header}
        ListHeaderComponentStyle={{ marginBottom: GRID_GAP }}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        renderItem={({ item }) => (
          <ShopProductCard
            product={item}
            onOpen={() =>
              router.push({
                pathname: "/product/[slug]",
                params: { slug: item.slug },
              })
            }
            style={{ width: cardWidth }}
          />
        )}
        refreshing={refreshing}
        onRefresh={() => void fetchFirstPage("refresh")}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />

      {cartReady && itemCount > 0 ? (
        <View
          style={{
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.separator,
            backgroundColor: colors.surface,
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          <ZingoButton
            title={`View cart · ${itemCount} ${itemCount === 1 ? "item" : "items"} · ${formatBdt(subtotal)}`}
            onPress={() => router.push("/cart")}
          />
        </View>
      ) : null}
    </View>
  );
}
