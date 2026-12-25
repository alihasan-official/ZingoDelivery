import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  View,
} from "react-native";

import {
  ZingoBadge,
  ZingoButton,
  ZingoEmptyState,
  ZingoFlex,
  ZingoInput,
  ZingoNotice,
  ZingoScreen,
  ZingoScrollScreen,
  ZingoSectionHeader,
  ZingoStickyFooter,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { ScreenTitle } from "@/components/customer-ui";
import { useCustomer } from "@/customer/CustomerProvider";
import type { CustomerAddress } from "@/customer/types";
import { errorMessage } from "@/lib/errors";
import { formatBdt } from "@/lib/format";
import { loadOpenShopZones, placeShopOrder } from "@/shop/api";
import { useShopCart } from "@/shop/CartProvider";
import {
  SHOP_BASE_DELIVERY_FEE,
  SHOP_PLATFORM_FEE,
  shopOrderTotal,
} from "@/shop/pricing";
import type { ShopZone } from "@/shop/types";

function addressSummary(address: CustomerAddress): string {
  return [address.address_line, address.landmark]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(", ");
}

function PickerRow({
  title,
  subtitle,
  selected,
  onPress,
  badge,
}: {
  title: string;
  subtitle?: string | null;
  selected: boolean;
  onPress: () => void;
  badge?: string;
}) {
  const { colors } = useZingoTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: selected ? colors.brand700 : colors.line,
        backgroundColor: selected ? colors.brand50 : colors.surface,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Ionicons
        name={selected ? "radio-button-on" : "radio-button-off"}
        size={20}
        color={selected ? colors.brand700 : colors.subtle}
        style={{ marginTop: 1 }}
      />
      <ZingoFlex
        direction="column"
        spacing={2}
        style={{ flex: 1, minWidth: 0 }}
      >
        <ZingoFlex
          direction="row"
          spacing={8}
          alignItems="center"
          justifyContent="space-between"
        >
          <ZingoText
            variant="bodySmall"
            style={{ fontWeight: "600", flexShrink: 1 }}
          >
            {title}
          </ZingoText>
          {badge ? <ZingoBadge tone="brand">{badge}</ZingoBadge> : null}
        </ZingoFlex>
        {subtitle ? (
          <ZingoText variant="caption" tone="muted">
            {subtitle}
          </ZingoText>
        ) : null}
      </ZingoFlex>
    </Pressable>
  );
}

export default function ShopCheckoutScreen() {
  const router = useRouter();
  const { colors } = useZingoTheme();
  const { session } = useAuth();
  const { profile, addresses } = useCustomer();
  const { items, isReady, subtotal, itemCount, clear, refresh } =
    useShopCart();

  const [addressId, setAddressId] = useState<string | null>(null);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [zones, setZones] = useState<ShopZone[]>([]);
  const [zonesLoading, setZonesLoading] = useState(true);
  const [zonesError, setZonesError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [placedError, setPlacedError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    phone?: string;
    address?: string;
    zone?: string;
  }>({});
  const [placing, setPlacing] = useState(false);
  const placingRef = useRef(false);

  const selectedAddress = useMemo(() => {
    if (addresses.length === 0) {
      return null;
    }
    return (
      addresses.find((address) => address.id === addressId) ??
      addresses.find((address) => address.is_default) ??
      addresses[0] ??
      null
    );
  }, [addressId, addresses]);

  const selectedZone = useMemo(() => {
    if (zones.length === 0) {
      return null;
    }
    return (
      zones.find((zone) => zone.id === zoneId) ??
      (zones.length === 1 ? zones[0] : null) ??
      null
    );
  }, [zoneId, zones]);

  const effectiveName = name.trim() || profile?.full_name?.trim() || "";
  const effectivePhone = phone.trim() || profile?.phone?.trim() || "";
  const effectiveZone = selectedZone;

  const totals = useMemo(
    () => shopOrderTotal(subtotal, effectiveZone?.free_delivery_min),
    [effectiveZone?.free_delivery_min, subtotal],
  );

  const loadZones = useCallback(async () => {
    setZonesLoading(true);
    setZonesError(null);
    try {
      const rows = await loadOpenShopZones();
      setZones(rows);
    } catch (caught) {
      setZones([]);
      setZonesError(errorMessage(caught, "Couldn't load delivery zones."));
    } finally {
      setZonesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadZones();
  }, [loadZones]);

  useEffect(() => {
    if (isReady) {
      void refresh();
    }
  }, [isReady, refresh]);

  const onPlaceOrder = useCallback(async () => {
    if (placingRef.current) {
      return;
    }
    const nextErrors: typeof fieldErrors = {};
    if (!effectiveName) {
      nextErrors.name = "Enter the recipient's name.";
    }
    const phoneDigits = effectivePhone.replace(/\D/g, "");
    if (!effectivePhone) {
      nextErrors.phone = "Enter a mobile number for the rider.";
    } else if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      nextErrors.phone = "Enter a valid mobile number.";
    }
    if (!selectedAddress) {
      nextErrors.address = "Choose a delivery address.";
    }
    if (!effectiveZone) {
      nextErrors.zone = "Choose an open delivery zone.";
    }
    if (items.length === 0) {
      nextErrors.address = nextErrors.address ?? "Your cart is empty.";
    }
    setFieldErrors(nextErrors);
    setPlacedError(null);
    if (Object.keys(nextErrors).length > 0 || !selectedAddress || !effectiveZone) {
      return;
    }

    placingRef.current = true;
    setPlacing(true);
    try {
      const result = await placeShopOrder({
        customerName: effectiveName,
        customerPhone: effectivePhone,
        zoneId: effectiveZone.id,
        deliveryAddress: addressSummary(selectedAddress),
        deliveryLat: selectedAddress.latitude,
        deliveryLng: selectedAddress.longitude,
        items: items.map((line) => ({
          product_id: line.id,
          quantity: line.quantity,
        })),
        deliveryNote: note.trim() || undefined,
      });
      clear();
      router.replace({
        pathname: "/shop-orders",
        params: {
          placed: result.orderNumber,
          total: String(result.totalPayable),
        },
      });
    } catch (caught) {
      setPlacedError(
        errorMessage(caught, "The order could not be placed. Please try again."),
      );
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  }, [
    clear,
    effectiveName,
    effectivePhone,
    effectiveZone,
    items,
    note,
    router,
    selectedAddress,
  ]);

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  if (!isReady) {
    return (
      <ZingoScreen>
        <View style={{ padding: 16 }}>
          <ZingoText variant="bodySmall" tone="muted">
            Loading your cart…
          </ZingoText>
        </View>
      </ZingoScreen>
    );
  }

  if (items.length === 0) {
    return (
      <ZingoScreen>
        <ZingoScrollScreen>
          <ZingoEmptyState
            title="Your cart is empty"
            body="Add a few items from the Shop tab before checking out."
            icon={
              <Ionicons name="cart-outline" size={26} color={colors.brand700} />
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

  const canSubmit = !placing && Boolean(effectiveZone) && Boolean(selectedAddress);

  return (
    <ZingoScreen>
      <ZingoScrollScreen
        contentContainerStyle={{ paddingTop: 12, paddingBottom: 28, gap: 16 }}
      >
        <ScreenTitle
          eyebrow="Checkout"
          title="Delivery details"
          subtitle={`${itemCount} ${itemCount === 1 ? "item" : "items"} · ${formatBdt(subtotal)}`}
        />

        {placedError ? <ZingoNotice>{placedError}</ZingoNotice> : null}

        <ZingoFlex direction="column" spacing={10}>
          <ZingoSectionHeader title="Recipient" />
          <ZingoInput
            label="Full name"
            placeholder="Your name"
            value={name}
            onChangeText={(next) => {
              setName(next);
              if (fieldErrors.name) {
                setFieldErrors((previous) => ({
                  ...previous,
                  name: undefined,
                }));
              }
            }}
            error={fieldErrors.name}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
          />
          <ZingoInput
            label="Mobile number"
            placeholder="01XXXXXXXXX"
            value={phone}
            onChangeText={(next) => {
              setPhone(next);
              if (fieldErrors.phone) {
                setFieldErrors((previous) => ({
                  ...previous,
                  phone: undefined,
                }));
              }
            }}
            error={fieldErrors.phone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            maxLength={20}
          />
          <ZingoInput
            label="Delivery note (optional)"
            placeholder="Gate colour, floor, nearby landmark…"
            value={note}
            onChangeText={setNote}
            helper="Up to 300 characters. Shared with the rider."
            maxLength={300}
            multiline
            style={{ minHeight: 74, textAlignVertical: "top" }}
          />
        </ZingoFlex>

        <ZingoFlex direction="column" spacing={10}>
          <ZingoSectionHeader
            title="Delivery address"
            subtitle="Pinned from your saved addresses."
            action={
              <ZingoButton
                title="Manage"
                variant="ghost"
                size="sm"
                onPress={() => router.push("/(tabs)/addresses")}
              />
            }
          />
          {addresses.length === 0 ? (
            <ZingoNotice tone="info">
              You don't have a saved delivery address yet. Add one in the
              Addresses tab, then come back to check out.
            </ZingoNotice>
          ) : (
            addresses.map((address) => (
              <PickerRow
                key={address.id}
                title={address.label || "Saved address"}
                subtitle={addressSummary(address)}
                selected={selectedAddress?.id === address.id}
                badge={address.is_default ? "Default" : undefined}
                onPress={() => {
                  setAddressId(address.id);
                  if (fieldErrors.address) {
                    setFieldErrors((previous) => ({
                      ...previous,
                      address: undefined,
                    }));
                  }
                }}
              />
            ))
          )}
          {fieldErrors.address ? (
            <ZingoText variant="caption" tone="danger">
              {fieldErrors.address}
            </ZingoText>
          ) : null}
          {selectedAddress ? (
            <ZingoText variant="caption" tone="subtle">
              Pin: {selectedAddress.latitude.toFixed(5)},{" "}
              {selectedAddress.longitude.toFixed(5)}
            </ZingoText>
          ) : null}
        </ZingoFlex>

        <ZingoFlex direction="column" spacing={10}>
          <ZingoSectionHeader
            title="Delivery zone"
            subtitle="Only zones open for orders right now are listed."
          />
          {zonesLoading ? (
            <ZingoText variant="bodySmall" tone="muted">
              Loading delivery zones…
            </ZingoText>
          ) : zonesError ? (
            <ZingoFlex direction="column" spacing={8}>
              <ZingoNotice>{zonesError}</ZingoNotice>
              <ZingoButton
                title="Try again"
                variant="secondary"
                onPress={() => void loadZones()}
              />
            </ZingoFlex>
          ) : zones.length === 0 ? (
            <ZingoNotice tone="info">
              No delivery zones are open right now. Please check back shortly.
            </ZingoNotice>
          ) : (
            zones.map((zone) => {
              const freeMin = zone.free_delivery_min;
              const detail = [
                zone.areas_description?.trim() || null,
                typeof freeMin === "number" && freeMin > 0
                  ? `Free delivery on orders ${formatBdt(freeMin)}+`
                  : null,
              ]
                .filter((part): part is string => Boolean(part))
                .join(" · ");
              return (
                <PickerRow
                  key={zone.id}
                  title={zone.name}
                  subtitle={detail || "Standard delivery fee applies"}
                  selected={effectiveZone?.id === zone.id}
                  onPress={() => {
                    setZoneId(zone.id);
                    if (fieldErrors.zone) {
                      setFieldErrors((previous) => ({
                        ...previous,
                        zone: undefined,
                      }));
                    }
                  }}
                />
              );
            })
          )}
          {fieldErrors.zone ? (
            <ZingoText variant="caption" tone="danger">
              {fieldErrors.zone}
            </ZingoText>
          ) : null}
        </ZingoFlex>

        <ZingoFlex direction="column" spacing={8}>
          <ZingoSectionHeader title="Order summary" />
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
            {items.map((line) => (
              <ZingoFlex
                key={line.id}
                direction="row"
                spacing={12}
                alignItems="flex-start"
                justifyContent="space-between"
              >
                <ZingoText
                  variant="bodySmall"
                  style={{ flex: 1, minWidth: 0 }}
                  numberOfLines={2}
                >
                  {line.quantity} × {line.name}
                </ZingoText>
                <ZingoText variant="bodySmall" style={{ fontWeight: "600" }}>
                  {formatBdt(line.price * line.quantity)}
                </ZingoText>
              </ZingoFlex>
            ))}
            <View
              style={{
                height: StyleSheet.hairlineWidth,
                backgroundColor: colors.separator,
                marginVertical: 2,
              }}
            />
            <ZingoFlex direction="row" justifyContent="space-between">
              <ZingoText variant="bodySmall" tone="muted">
                Subtotal
              </ZingoText>
              <ZingoText variant="bodySmall">{formatBdt(subtotal)}</ZingoText>
            </ZingoFlex>
            <ZingoFlex direction="row" justifyContent="space-between">
              <ZingoText variant="bodySmall" tone="muted">
                Delivery fee
              </ZingoText>
              <ZingoText variant="bodySmall">
                {effectiveZone
                  ? totals.deliveryFee === 0
                    ? "Free"
                    : formatBdt(totals.deliveryFee)
                  : `from ${formatBdt(SHOP_BASE_DELIVERY_FEE)}`}
              </ZingoText>
            </ZingoFlex>
            <ZingoFlex direction="row" justifyContent="space-between">
              <ZingoText variant="bodySmall" tone="muted">
                Platform fee
              </ZingoText>
              <ZingoText variant="bodySmall">
                {formatBdt(SHOP_PLATFORM_FEE)}
              </ZingoText>
            </ZingoFlex>
            <View
              style={{
                height: StyleSheet.hairlineWidth,
                backgroundColor: colors.separator,
              }}
            />
            <ZingoFlex direction="row" justifyContent="space-between">
              <ZingoText variant="body" style={{ fontWeight: "700" }}>
                {effectiveZone ? "Total (cash)" : "Estimated total"}
              </ZingoText>
              <ZingoText variant="body" style={{ fontWeight: "700" }}>
                {formatBdt(effectiveZone ? totals.total : subtotal + SHOP_PLATFORM_FEE + SHOP_BASE_DELIVERY_FEE)}
              </ZingoText>
            </ZingoFlex>
            <ZingoText variant="caption" tone="subtle">
              The final total is confirmed by the server when you place the
              order. Delivery is payable in cash to the rider.
            </ZingoText>
          </ZingoFlex>
        </ZingoFlex>

        <ZingoNotice tone="info">
          Cash on delivery: keep {formatBdt(effectiveZone ? totals.total : subtotal + SHOP_PLATFORM_FEE + SHOP_BASE_DELIVERY_FEE)} ready
          when your order arrives. You can cancel free of charge while the
          order is still pending.
        </ZingoNotice>
      </ZingoScrollScreen>

      <ZingoStickyFooter hint="Cash on delivery · Pay the rider when your order arrives">
        <ZingoButton
          title={
            effectiveZone
              ? `Place order · ${formatBdt(totals.total)}`
              : "Place order"
          }
          loading={placing}
          disabled={!canSubmit}
          onPress={() => void onPlaceOrder()}
        />
      </ZingoStickyFooter>
    </ZingoScreen>
  );
}
