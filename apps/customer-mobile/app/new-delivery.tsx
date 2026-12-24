import { Redirect, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import {
  calculateDeliveryFee,
  roundBdt,
  type DhFeeQuoteBreakdown,
} from "@zingodelivery/domain";
import {
  ZingoButton,
  ZingoCard,
  ZingoFlex,
  ZingoEmptyState,
  ZingoInput,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoSectionHeader,
  ZingoStickyFooter,
  ZingoText,
  ZingoScreen,
  useIsTablet,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import {
  IonIcon,
  ListIcon,
  Skeleton,
  type CustomerIconName,
} from "@/components/customer-ui";
import {
  placeDeliveryOrder,
  validateOrderInput,
} from "@/customer/api";
import { useCustomer } from "@/customer/CustomerProvider";
import type {
  CustomerAddress,
  DhPackageCategory,
} from "@/customer/types";
import { errorMessage } from "@/lib/errors";
import { formatDistance, matchServiceArea } from "@/lib/geo";
import { estimateRouteDistance } from "@/lib/geoApi";
import { formatBdt, formatBdtDecimal } from "@/lib/format";

const CATEGORIES: ReadonlyArray<{
  value: DhPackageCategory;
  label: string;
  icon: CustomerIconName;
}> = [
  { value: "parcel", label: "Parcel", icon: "cube-outline" },
  { value: "document", label: "Document", icon: "document-text-outline" },
  { value: "food", label: "Food", icon: "restaurant-outline" },
  { value: "grocery", label: "Grocery", icon: "basket-outline" },
  { value: "medicine", label: "Medicine", icon: "medkit-outline" },
  { value: "other", label: "Other", icon: "ellipsis-horizontal-outline" },
];

type DistanceState =
  | { status: "idle"; km: null }
  | { status: "loading"; km: null }
  | { status: "ready"; km: number; source: "osrm" | "haversine" }
  | { status: "error"; km: null; message: string };

function AddressOption({
  address,
  selected,
  onPress,
  roleLabel,
}: {
  address: CustomerAddress;
  selected: boolean;
  onPress: () => void;
  roleLabel: string;
}) {
  const { colors } = useZingoTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${roleLabel}: ${address.label}, ${address.address_line}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 14,
        borderRadius: 16,
        borderWidth: selected ? 1.5 : StyleSheetHairline,
        borderColor: selected ? colors.brand700 : colors.separator,
        backgroundColor: pressed ? colors.surface2 : colors.surface,
      })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <ZingoText
          variant="body"
          style={{ fontWeight: "600", color: colors.content }}
          numberOfLines={1}
        >
          {address.label}
        </ZingoText>
        <ZingoText variant="caption" tone="muted" numberOfLines={2}>
          {address.address_line}
        </ZingoText>
      </View>
      <IonIcon
        name={selected ? "checkmark-circle" : "ellipse-outline"}
        size={24}
        color={selected ? colors.brand700 : colors.placeholder}
      />
    </Pressable>
  );
}

const StyleSheetHairline = 0.5;

export default function NewDeliveryScreen() {
  const { session, loading: authLoading } = useAuth();
  const {
    addresses,
    serviceAreas,
    pricing,
    loading: customerLoading,
    error: profileError,
    profile,
    refresh,
  } = useCustomer();
  const router = useRouter();
  const isTablet = useIsTablet();
  const { colors, spacing } = useZingoTheme();

  const [pickupId, setPickupId] = useState<string | null>(null);
  const [dropoffId, setDropoffId] = useState<string | null>(null);
  const [category, setCategory] = useState<DhPackageCategory>("parcel");
  const [description, setDescription] = useState("");
  const [weight, setWeight] = useState("");
  const [cod, setCod] = useState("");
  const [notes, setNotes] = useState("");
  const [distance, setDistance] = useState<DistanceState>({
    status: "idle",
    km: null,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (addresses.length === 0) {
      setPickupId(null);
      setDropoffId(null);
      return;
    }
    setPickupId((current) => {
      if (current && addresses.some((address) => address.id === current)) {
        return current;
      }
      return (
        addresses.find((address) => address.is_default)?.id ??
        addresses[0]?.id ??
        null
      );
    });
    setDropoffId((current) => {
      if (
        current &&
        addresses.some((address) => address.id === current) &&
        current !== pickupId
      ) {
        return current;
      }
      const preferredPickup =
        addresses.find((address) => address.id === pickupId)?.id ??
        addresses.find((address) => address.is_default)?.id ??
        addresses[0]?.id;
      return (
        addresses.find((address) => address.id !== preferredPickup)?.id ?? null
      );
    });
  }, [addresses, pickupId]);

  const pickup =
    addresses.find((address) => address.id === pickupId) ?? null;
  const dropoff =
    addresses.find((address) => address.id === dropoffId) ?? null;

  const pickupLat = pickup ? Number(pickup.latitude) : null;
  const pickupLng = pickup ? Number(pickup.longitude) : null;
  const dropoffLat = dropoff ? Number(dropoff.latitude) : null;
  const dropoffLng = dropoff ? Number(dropoff.longitude) : null;

  useEffect(() => {
    let active = true;
    if (
      pickupId === null ||
      dropoffId === null ||
      pickupId === dropoffId ||
      pickupLat === null ||
      pickupLng === null ||
      dropoffLat === null ||
      dropoffLng === null
    ) {
      setDistance({ status: "idle", km: null });
      return () => {
        active = false;
      };
    }
    setDistance({ status: "loading", km: null });
    estimateRouteDistance(
      { latitude: pickupLat, longitude: pickupLng },
      { latitude: dropoffLat, longitude: dropoffLng },
    )
      .then((estimate) => {
        if (active) {
          setDistance({
            status: "ready",
            km: estimate.distanceKm,
            source: estimate.source,
          });
        }
      })
      .catch((caught) => {
        if (active) {
          setDistance({
            status: "error",
            km: null,
            message: errorMessage(
              caught,
              "Couldn't estimate the distance. Please try again.",
            ),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [dropoffId, dropoffLat, dropoffLng, pickupId, pickupLat, pickupLng]);

  const dropoffArea = useMemo(() => {
    if (!dropoff) {
      return null;
    }
    return matchServiceArea(
      {
        latitude: Number(dropoff.latitude),
        longitude: Number(dropoff.longitude),
      },
      serviceAreas.map((area) => ({
        id: area.id,
        name: area.name,
        city: area.city,
        centerLat: Number(area.center_lat),
        centerLng: Number(area.center_lng),
        radiusKm: Number(area.radius_km),
      })),
    );
  }, [dropoff, serviceAreas]);

  const pickupArea = useMemo(() => {
    if (!pickup) {
      return null;
    }
    return matchServiceArea(
      {
        latitude: Number(pickup.latitude),
        longitude: Number(pickup.longitude),
      },
      serviceAreas.map((area) => ({
        id: area.id,
        name: area.name,
        city: area.city,
        centerLat: Number(area.center_lat),
        centerLng: Number(area.center_lng),
        radiusKm: Number(area.radius_km),
      })),
    );
  }, [pickup, serviceAreas]);

  const quoteResult = useMemo<{
    breakdown: DhFeeQuoteBreakdown | null;
    error: string | null;
  }>(() => {
    if (distance.status !== "ready" || distance.km === null) {
      return { breakdown: null, error: null };
    }
    if (distance.km > pricing.maxDistanceKm) {
      return {
        breakdown: null,
        error: `This route is ${distance.km.toFixed(1)} km. Deliveries are limited to ${pricing.maxDistanceKm} km.`,
      };
    }
    try {
      return {
        breakdown: calculateDeliveryFee({ distanceKm: distance.km }, pricing),
        error: null,
      };
    } catch (caught) {
      return { breakdown: null, error: errorMessage(caught) };
    }
  }, [distance, pricing]);

  const codValue = cod.trim() === "" ? 0 : Number(cod.trim());
  const codValid = Number.isFinite(codValue) && codValue >= 0;
  const totalCollectable =
    quoteResult.breakdown && codValid
      ? roundBdt(quoteResult.breakdown.totalFee + codValue)
      : null;
  const suspended = profile?.status === "suspended";
  const readyToPlace =
    Boolean(
      pickup &&
        dropoff &&
        pickup.id !== dropoff.id &&
        pickupArea &&
        dropoffArea &&
        quoteResult.breakdown,
    ) &&
    distance.status === "ready" &&
    !suspended;

  if (authLoading || customerLoading) {
    return (
      <ZingoScreen>
        <ZingoScrollScreen>
          <ZingoText variant="bodySmall" tone="muted">
            Loading your addresses…
          </ZingoText>
        </ZingoScrollScreen>
      </ZingoScreen>
    );
  }

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  async function handlePlaceOrder() {
    setSubmitError(null);
    if (
      !session?.user.id ||
      !pickup ||
      !dropoff ||
      !dropoffArea ||
      !quoteResult.breakdown ||
      distance.status !== "ready"
    ) {
      setSubmitError("Choose pickup and drop-off addresses first.");
      return;
    }
    if (description.trim().length < 2) {
      setSubmitError("Describe the package (at least 2 characters).");
      return;
    }
    if (description.trim().length > 1000) {
      setSubmitError("Package description must be 1,000 characters or fewer.");
      return;
    }
    let weightKg: number | null = null;
    if (weight.trim().length > 0) {
      weightKg = Number(weight.trim());
      if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 100) {
        setSubmitError("Weight must be between 0 and 100 kg, or left blank.");
        return;
      }
    }
    if (!codValid) {
      setSubmitError("Enter a valid cash-on-delivery amount.");
      return;
    }
    if (notes.trim().length > 1000) {
      setSubmitError("Notes must be 1,000 characters or fewer.");
      return;
    }
    const validation = validateOrderInput({
      pickupAddress: pickup,
      dropoffAddress: dropoff,
      packageDescription: description,
      packageCategory: category,
      packageWeightKg: weightKg,
      codAmount: codValue,
      notes,
      distanceKm: distance.km,
      pricing,
      serviceAreaId: dropoffArea.id,
    });
    if (!validation.ok) {
      setSubmitError(validation.message);
      return;
    }
    setSubmitting(true);
    try {
      const order = await placeDeliveryOrder({
        customerId: session.user.id,
        pickupAddress: pickup,
        dropoffAddress: dropoff,
        serviceAreaId: dropoffArea.id,
        packageDescription: description,
        packageCategory: category,
        packageWeightKg: weightKg,
        codAmount: codValue,
        customerNotes: notes,
        distanceKm: distance.km,
        pricing,
      });
      await refresh();
      router.replace({
        pathname: "/orders/[id]",
        params: { id: order.id },
      });
    } catch (caught) {
      setSubmitError(
        errorMessage(caught, "Couldn't place your delivery. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (addresses.length < 2) {
    return (
      <ZingoScrollScreen>
        <ZingoEmptyState
          title="Add two saved addresses"
          body="You need a pickup and a drop-off address before booking a delivery."
          icon={<IonIcon name="location-outline" size={26} color="#047857" />}
          action={
            <ZingoButton
              title="Go to saved addresses"
              onPress={() => router.push("/(tabs)/addresses")}
            />
          }
        />
      </ZingoScrollScreen>
    );
  }

  const breakdown = quoteResult.breakdown;

  return (
    <ZingoScreen>
      <ZingoScrollScreen contentContainerStyle={{ paddingBottom: 24 }}>
        {profileError ? <ZingoNotice>{profileError}</ZingoNotice> : null}
        {suspended ? (
          <ZingoNotice>
            Your account is suspended and can't place new deliveries.
          </ZingoNotice>
        ) : null}

        <ZingoSectionHeader
          title="Route"
          subtitle="Choose where the rider picks up and delivers."
        />
        <ZingoFlex direction="column" spacing={12}>
          <ZingoFlex direction="column" spacing={8}>
            <ZingoFlex direction="row" spacing={8} alignItems="center">
              <ListIcon icon="arrow-up-circle-outline" />
              <ZingoText variant="label" tone="muted">
                PICKUP FROM
              </ZingoText>
            </ZingoFlex>
            {addresses.map((address) => (
              <AddressOption
                key={`pickup-${address.id}`}
                address={address}
                selected={address.id === pickupId}
                onPress={() => {
                  setPickupId(address.id);
                  if (address.id === dropoffId) {
                    setDropoffId(
                      addresses.find((item) => item.id !== address.id)?.id ??
                        null,
                    );
                  }
                }}
                roleLabel="Pickup"
              />
            ))}
          </ZingoFlex>

          <ZingoFlex direction="column" spacing={8}>
            <ZingoFlex direction="row" spacing={8} alignItems="center">
              <ListIcon icon="arrow-down-circle-outline" tint="orange" />
              <ZingoText variant="label" tone="muted">
                DELIVER TO
              </ZingoText>
            </ZingoFlex>
            {addresses.map((address) => (
              <AddressOption
                key={`dropoff-${address.id}`}
                address={address}
                selected={address.id === dropoffId}
                onPress={() => {
                  setDropoffId(address.id);
                  if (address.id === pickupId) {
                    setPickupId(
                      addresses.find((item) => item.id !== address.id)?.id ??
                        null,
                    );
                  }
                }}
                roleLabel="Drop-off"
              />
            ))}
          </ZingoFlex>
        </ZingoFlex>

        {dropoff && serviceAreas.length > 0 && !dropoffArea ? (
          <ZingoNotice>
            This drop-off is outside the active delivery area. Choose another
            saved address.
          </ZingoNotice>
        ) : null}
        {pickup && serviceAreas.length > 0 && !pickupArea ? (
          <ZingoNotice>
            This pickup is outside the active delivery area.
          </ZingoNotice>
        ) : null}

        <ZingoSectionHeader
          title="Package"
          subtitle="Tell the rider what to carry."
        />
        <ZingoCard style={{ gap: 12, padding: 16 }}>
          <ZingoFlex direction="row" spacing={8} style={{ flexWrap: "wrap" }}>
            {CATEGORIES.map((item) => {
              const selected = item.value === category;
              return (
                <Pressable
                  key={item.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={item.label}
                  onPress={() => setCategory(item.value)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 12,
                    minHeight: 38,
                    borderRadius: 19,
                    borderWidth: selected ? 1.5 : 0.5,
                    borderColor: selected ? colors.brand700 : colors.separator,
                    backgroundColor: selected
                      ? colors.brand50
                      : pressed
                        ? colors.surface2
                        : colors.surface,
                  })}
                >
                  <IonIcon
                    name={item.icon}
                    size={15}
                    color={selected ? colors.brand700 : colors.muted}
                  />
                  <ZingoText
                    variant="caption"
                    style={{
                      fontSize: 13,
                      fontWeight: "600",
                      color: selected ? colors.brand700 : colors.content,
                    }}
                  >
                    {item.label}
                  </ZingoText>
                </Pressable>
              );
            })}
          </ZingoFlex>
          <ZingoInput
            label="Package description"
            placeholder="e.g. Documents envelope, 2 kg"
            value={description}
            onChangeText={setDescription}
            multiline
            style={{ minHeight: 76, textAlignVertical: "top" }}
          />
          <ZingoFlex direction="row" spacing={spacing.sm}>
            <View style={{ flex: 1 }}>
              <ZingoInput
                label="Weight kg (optional)"
                placeholder="e.g. 1.5"
                keyboardType="decimal-pad"
                value={weight}
                onChangeText={setWeight}
              />
            </View>
            <View style={{ flex: 1 }}>
              <ZingoInput
                label="Cash on delivery (৳)"
                placeholder="0"
                keyboardType="decimal-pad"
                value={cod}
                onChangeText={setCod}
                helper="Max ৳5,000"
              />
            </View>
          </ZingoFlex>
          <ZingoInput
            label="Notes for the rider (optional)"
            placeholder="Fragile, call before arrival…"
            value={notes}
            onChangeText={setNotes}
            multiline
            style={{ minHeight: 66, textAlignVertical: "top" }}
          />
        </ZingoCard>

        <ZingoSectionHeader title="Delivery fee" />
        <ZingoCard style={{ gap: 10, padding: 16 }}>
          {distance.status === "loading" ? (
            <ZingoFlex direction="column" spacing={8}>
              <Skeleton width="58%" height={12} />
              <Skeleton width="36%" height={20} radius={10} />
            </ZingoFlex>
          ) : null}
          {distance.status === "error" ? (
            <ZingoNotice>{distance.message}</ZingoNotice>
          ) : null}
          {distance.status === "ready" && quoteResult.error ? (
            <ZingoNotice>{quoteResult.error}</ZingoNotice>
          ) : null}
          {breakdown && distance.status === "ready" ? (
            <>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <ZingoText variant="bodySmall" tone="muted">
                  Distance · {formatDistance(breakdown.distanceKm)}
                </ZingoText>
                <ZingoText variant="caption" tone="subtle">
                  {distance.source === "osrm"
                    ? "Driving route"
                    : "Estimated road distance"}
                </ZingoText>
              </View>
              <View
                style={{
                  height: 0.5,
                  backgroundColor: colors.separator,
                }}
              />
              <FeeRow label="Base fee" value={formatBdt(breakdown.baseFee)} />
              <FeeRow
                label="Distance fee"
                value={formatBdt(breakdown.distanceFee)}
              />
              {breakdown.serviceFee > 0 ? (
                <FeeRow
                  label="Service fee"
                  value={formatBdt(breakdown.serviceFee)}
                />
              ) : null}
              <View
                style={{
                  height: 0.5,
                  backgroundColor: colors.separator,
                }}
              />
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <ZingoText variant="cardTitle">Delivery fee</ZingoText>
                <ZingoText variant="price">
                  {formatBdt(breakdown.totalFee)}
                </ZingoText>
              </View>
            </>
          ) : null}
          {distance.status === "idle" ? (
            <ZingoText variant="bodySmall" tone="muted">
              Choose different pickup and drop-off addresses to see the fee.
            </ZingoText>
          ) : null}
        </ZingoCard>

        <ZingoCard
          style={{
            backgroundColor: colors.brand50,
            borderColor: colors.brand200,
            padding: 14,
            gap: 4,
          }}
        >
          <ZingoText variant="eyebrow" tone="brand">
            CASH ON DELIVERY
          </ZingoText>
          <ZingoText variant="caption" tone="muted">
            Pay the rider in cash when your package arrives. The rider collects
            the delivery fee plus any cash-on-delivery amount you entered.
          </ZingoText>
        </ZingoCard>
      </ZingoScrollScreen>

      <ZingoStickyFooter
        hint={
          totalCollectable !== null
            ? `Total cash on delivery: ${formatBdtDecimal(totalCollectable)}`
            : "Cash on delivery only"
        }
      >
        {submitError ? <ZingoNotice>{submitError}</ZingoNotice> : null}
        <ZingoButton
          title={
            submitting
              ? "Placing delivery…"
              : breakdown
                ? `Place delivery · ${formatBdt(breakdown.totalFee)}`
                : "Place delivery"
          }
          loading={submitting}
          disabled={!readyToPlace || submitting}
          onPress={() => void handlePlaceOrder()}
        />
      </ZingoStickyFooter>
    </ZingoScreen>
  );
}

function FeeRow({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
    >
      <ZingoText variant="bodySmall" tone="muted">
        {label}
      </ZingoText>
      <ZingoText variant="bodySmall" style={{ fontWeight: "600" }}>
        {value}
      </ZingoText>
    </View>
  );
}
