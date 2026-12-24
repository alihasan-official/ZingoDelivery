import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  Switch,
  View,
} from "react-native";

import { matchServiceArea } from "@/lib/geo";
import type { CustomerAddress, ServiceAreaRow } from "@/customer/types";
import { searchPlaces, type PlaceSearchResult } from "@/lib/geoApi";
import { errorMessage } from "@/lib/errors";
import {
  ZingoBadge,
  ZingoButton,
  ZingoCard,
  ZingoEmptyState,
  ZingoGroupedList,
  ZingoInput,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoSheet,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { IonIcon, ListIcon, ScreenTitle } from "@/components/customer-ui";
import {
  deleteCustomerAddress,
  saveCustomerAddress,
  setDefaultCustomerAddress,
} from "@/customer/api";
import { useCustomer } from "@/customer/CustomerProvider";

type AddressFormValues = {
  id?: string;
  label: string;
  addressLine: string;
  landmark: string;
  latitude: string;
  longitude: string;
  contactName: string;
  contactPhone: string;
  isDefault: boolean;
};

function emptyForm(isFirst: boolean): AddressFormValues {
  return {
    label: "Home",
    addressLine: "",
    landmark: "",
    latitude: "",
    longitude: "",
    contactName: "",
    contactPhone: "",
    isDefault: isFirst,
  };
}

function formFromAddress(address: CustomerAddress): AddressFormValues {
  return {
    id: address.id,
    label: address.label,
    addressLine: address.address_line,
    landmark: address.landmark ?? "",
    latitude: String(address.latitude),
    longitude: String(address.longitude),
    contactName: address.contact_name ?? "",
    contactPhone: address.contact_phone ?? "",
    isDefault: address.is_default,
  };
}

function findServiceAreaId(
  latitude: number,
  longitude: number,
  areas: ServiceAreaRow[],
): string | null {
  const match = matchServiceArea(
    { latitude, longitude },
    areas.map((area) => ({
      id: area.id,
      name: area.name,
      city: area.city,
      centerLat: Number(area.center_lat),
      centerLng: Number(area.center_lng),
      radiusKm: Number(area.radius_km),
    })),
  );
  return match?.id ?? null;
}

function AddressFormSheet({
  visible,
  initial,
  serviceAreas,
  onClose,
  onSaved,
}: {
  visible: boolean;
  initial: AddressFormValues;
  serviceAreas: ServiceAreaRow[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { session } = useAuth();
  const { colors, spacing } = useZingoTheme();
  const [form, setForm] = useState<AddressFormValues>(initial);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = useCallback(
    <K extends keyof AddressFormValues>(key: K, value: AddressFormValues[K]) => {
      setForm((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  async function runSearch() {
    if (query.trim().length < 2) {
      setSearchMessage("Type at least 2 characters to search.");
      return;
    }
    setSearching(true);
    setSearchMessage(null);
    setResults([]);
    try {
      const outcome = await searchPlaces(query);
      if (!outcome.configured) {
        setSearchMessage(
          "Address search isn't configured. Enter the address and coordinates manually below.",
        );
      } else if (outcome.results.length === 0) {
        setSearchMessage(
          "No matching places found in Chattogram. Try a landmark or enter coordinates manually.",
        );
      } else {
        setResults(outcome.results);
      }
    } catch (caught) {
      setSearchMessage(
        errorMessage(caught, "Address search is unavailable right now."),
      );
    } finally {
      setSearching(false);
    }
  }

  function applyPlace(place: PlaceSearchResult) {
    setForm((prev) => ({
      ...prev,
      addressLine: place.displayName.slice(0, 500),
      latitude: place.latitude.toFixed(6),
      longitude: place.longitude.toFixed(6),
    }));
    setResults([]);
    setSearchMessage(null);
  }

  async function handleSave() {
    setError(null);
    if (!session?.user.id) {
      setError("Sign in again to save an address.");
      return;
    }
    const label = form.label.trim();
    const addressLine = form.addressLine.trim();
    const latitude = Number(form.latitude.trim());
    const longitude = Number(form.longitude.trim());
    if (label.length < 1 || label.length > 60) {
      setError("Label must be between 1 and 60 characters.");
      return;
    }
    if (addressLine.length < 5 || addressLine.length > 500) {
      setError("Address must be between 5 and 500 characters.");
      return;
    }
    if (
      !form.latitude.trim() ||
      !form.longitude.trim() ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      setError("Enter valid latitude (-90 to 90) and longitude (-180 to 180).");
      return;
    }
    if (form.landmark.trim().length > 250) {
      setError("Landmark must be 250 characters or fewer.");
      return;
    }
    if (form.contactName.trim().length > 160) {
      setError("Contact name must be 160 characters or fewer.");
      return;
    }
    if (form.contactPhone.trim().length > 32) {
      setError("Contact phone must be 32 characters or fewer.");
      return;
    }
    setSaving(true);
    try {
      await saveCustomerAddress(
        session.user.id,
        {
          label,
          address_line: addressLine,
          landmark: form.landmark.trim() || null,
          latitude,
          longitude,
          service_area_id: findServiceAreaId(latitude, longitude, serviceAreas),
          contact_name: form.contactName.trim() || null,
          contact_phone: form.contactPhone.trim() || null,
          is_default: form.isDefault,
        },
        form.id,
      );
      await onSaved();
    } catch (caught) {
      setError(errorMessage(caught, "Couldn't save this address."));
    } finally {
      setSaving(false);
    }
  }

  const matchedArea = useMemo(() => {
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return null;
    }
    if (
      !form.latitude.trim() ||
      !form.longitude.trim() ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return null;
    }
    return findServiceAreaId(latitude, longitude, serviceAreas);
  }, [form.latitude, form.longitude, serviceAreas]);

  return (
    <ZingoSheet
      visible={visible}
      title={form.id ? "Edit address" : "Add address"}
      subtitle="Save a pickup or drop-off place for quick booking."
      onClose={onClose}
      footer={
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <ZingoButton
            title="Cancel"
            variant="secondary"
            onPress={onClose}
            style={{ flex: 1 }}
          />
          <ZingoButton
            title={saving ? "Saving…" : "Save address"}
            loading={saving}
            disabled={saving}
            onPress={() => void handleSave()}
            style={{ flex: 1.4 }}
          />
        </View>
      }
    >
      <View style={{ gap: 6 }}>
        <ZingoText variant="label" tone="muted">
          SEARCH IN CHATTOGRAM
        </ZingoText>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <ZingoInput
              placeholder="e.g. Agrabad, Chattogram"
              value={query}
              onChangeText={setQuery}
              autoCapitalize="words"
            />
          </View>
          <View style={{ paddingTop: 5 }}>
            <ZingoButton
              title={searching ? "…" : "Search"}
              variant="tinted"
              size="sm"
              loading={searching}
              disabled={searching}
              onPress={() => void runSearch()}
            />
          </View>
        </View>
        {searchMessage ? (
          <ZingoText variant="caption" tone="muted">
            {searchMessage}
          </ZingoText>
        ) : null}
        {results.length > 0 ? (
          <ZingoGroupedList>
            {results.map((place, index) => (
              <Pressable
                key={`${place.latitude}-${place.longitude}-${index}`}
                accessibilityRole="button"
                accessibilityLabel={`Use ${place.displayName}`}
                onPress={() => applyPlace(place)}
                style={({ pressed }) => ({
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  backgroundColor: pressed ? colors.surface2 : "transparent",
                  borderBottomWidth:
                    index < results.length - 1 ? 0.5 : 0,
                  borderBottomColor: colors.separator,
                })}
              >
                <ZingoText variant="bodySmall" numberOfLines={2}>
                  {place.displayName}
                </ZingoText>
              </Pressable>
            ))}
          </ZingoGroupedList>
        ) : null}
      </View>

      <ZingoInput
        label="Label"
        placeholder="Home, Office, Warehouse…"
        value={form.label}
        onChangeText={(value) => update("label", value)}
      />
      <ZingoInput
        label="Address"
        placeholder="House, road, area"
        value={form.addressLine}
        onChangeText={(value) => update("addressLine", value)}
        multiline
        style={{ minHeight: 70, textAlignVertical: "top" }}
      />
      <ZingoInput
        label="Landmark (optional)"
        placeholder="Near GEC Circle"
        value={form.landmark}
        onChangeText={(value) => update("landmark", value)}
      />

      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <ZingoInput
            label="Latitude"
            placeholder="22.3569"
            keyboardType="decimal-pad"
            value={form.latitude}
            onChangeText={(value) => update("latitude", value)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <ZingoInput
            label="Longitude"
            placeholder="91.7832"
            keyboardType="decimal-pad"
            value={form.longitude}
            onChangeText={(value) => update("longitude", value)}
          />
        </View>
      </View>
      {matchedArea ? (
        <ZingoText variant="caption" tone="success">
          Inside the {serviceAreas.find((area) => area.id === matchedArea)?.name ?? "active"}{" "}
          delivery area.
        </ZingoText>
      ) : form.latitude.trim() && form.longitude.trim() ? (
        <ZingoText variant="caption" tone="warning">
          Outside the active Chattogram delivery area. You can save it, but
          orders may not be available here.
        </ZingoText>
      ) : null}

      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <ZingoInput
            label="Contact name (optional)"
            placeholder="Receiver or sender"
            value={form.contactName}
            onChangeText={(value) => update("contactName", value)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <ZingoInput
            label="Contact phone (optional)"
            placeholder="+8801…"
            keyboardType="phone-pad"
            value={form.contactPhone}
            onChangeText={(value) => update("contactPhone", value)}
          />
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: colors.surface,
          borderRadius: 16,
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderWidth: 0.5,
          borderColor: colors.separator,
        }}
      >
        <View style={{ flex: 1, paddingRight: 12 }}>
          <ZingoText variant="body" style={{ fontWeight: "500" }}>
            Set as default address
          </ZingoText>
          <ZingoText variant="caption" tone="muted">
            Pre-selected for new deliveries.
          </ZingoText>
        </View>
        <Switch
          value={form.isDefault}
          onValueChange={(value) => update("isDefault", value)}
          trackColor={{ false: colors.separator, true: colors.brand500 }}
          thumbColor={colors.white}
          accessibilityLabel="Set as default address"
        />
      </View>

      {error ? <ZingoNotice>{error}</ZingoNotice> : null}
    </ZingoSheet>
  );
}

export default function AddressesScreen() {
  const { session } = useAuth();
  const {
    addresses,
    serviceAreas,
    loading,
    refreshing,
    error: loadError,
    refresh,
  } = useCustomer();
  const { colors, spacing } = useZingoTheme();
  const [sheetVisible, setSheetVisible] = useState(false);
  const [initialForm, setInitialForm] = useState<AddressFormValues>(() =>
    emptyForm(true),
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  function openAdd() {
    setActionError(null);
    setInitialForm(emptyForm(addresses.length === 0));
    setSheetVisible(true);
  }

  function openEdit(address: CustomerAddress) {
    setActionError(null);
    setInitialForm(formFromAddress(address));
    setSheetVisible(true);
  }

  async function handleSaved() {
    await refresh();
    setSheetVisible(false);
    setNotice("Address saved.");
  }

  async function handleSetDefault(addressId: string) {
    if (!session?.user.id) {
      return;
    }
    setBusyId(addressId);
    setActionError(null);
    try {
      await setDefaultCustomerAddress(session.user.id, addressId);
      await refresh();
      setNotice("Default address updated.");
    } catch (caught) {
      setActionError(errorMessage(caught, "Couldn't update the default address."));
    } finally {
      setBusyId(null);
    }
  }

  async function performDelete(addressId: string) {
    setBusyId(addressId);
    setActionError(null);
    try {
      await deleteCustomerAddress(addressId);
      await refresh();
      setNotice("Address removed.");
    } catch (caught) {
      setActionError(errorMessage(caught, "Couldn't delete this address."));
    } finally {
      setBusyId(null);
    }
  }

  function confirmDelete(address: CustomerAddress) {
    Alert.alert(
      "Delete address?",
      `"${address.label}" will be removed from your saved places.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void performDelete(address.id),
        },
      ],
    );
  }

  return (
    <>
      <ZingoScrollScreen
        refreshing={refreshing}
        onRefresh={() => void refresh()}
      >
        <ScreenTitle
          title="Addresses"
          subtitle="Saved pickup and drop-off places."
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add address"
              onPress={openAdd}
              style={({ pressed }) => ({
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? "#046C4E" : "#047857",
              })}
            >
              <IonIcon name="add" size={24} color="#FFFFFF" />
            </Pressable>
          }
        />

        {loadError ? <ZingoNotice>{loadError}</ZingoNotice> : null}
        {actionError ? <ZingoNotice>{actionError}</ZingoNotice> : null}
        {notice ? <ZingoNotice tone="success">{notice}</ZingoNotice> : null}

        {loading && addresses.length === 0 ? (
          <ZingoCard>
            <ZingoText variant="bodySmall" tone="muted">
              Loading your addresses…
            </ZingoText>
          </ZingoCard>
        ) : null}

        {!loading && addresses.length === 0 ? (
          <ZingoEmptyState
            title="No saved addresses"
            body="Add your home, office or a frequent pickup point so booking takes seconds."
            icon={<IonIcon name="location-outline" size={26} color="#047857" />}
            action={<ZingoButton title="Add address" onPress={openAdd} />}
          />
        ) : null}

        <View style={{ gap: 12 }}>
          {addresses.map((address) => {
            const busy = busyId === address.id;
            return (
              <ZingoCard key={address.id} style={{ padding: 16, gap: 10 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      flex: 1,
                    }}
                  >
                    <ListIcon icon="location-outline" />
                    <ZingoText
                      variant="body"
                      style={{ fontWeight: "600", fontSize: 17 }}
                      numberOfLines={1}
                    >
                      {address.label}
                    </ZingoText>
                  </View>
                  {address.is_default ? (
                    <ZingoBadge tone="success">DEFAULT</ZingoBadge>
                  ) : null}
                </View>
                <View style={{ gap: 3, paddingLeft: 40 }}>
                  <ZingoText variant="bodySmall" style={{ color: colors.content }}>
                    {address.address_line}
                  </ZingoText>
                  {address.landmark ? (
                    <ZingoText variant="caption" tone="muted">
                      {address.landmark}
                    </ZingoText>
                  ) : null}
                  {address.contact_name || address.contact_phone ? (
                    <ZingoText variant="caption" tone="subtle">
                      {[address.contact_name, address.contact_phone]
                        .filter(Boolean)
                        .join(" · ")}
                    </ZingoText>
                  ) : null}
                  <ZingoText variant="caption" tone="subtle">
                    {Number(address.latitude).toFixed(4)},{" "}
                    {Number(address.longitude).toFixed(4)}
                  </ZingoText>
                </View>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.md,
                    paddingTop: 10,
                    marginLeft: 40,
                    borderTopWidth: 0.5,
                    borderTopColor: colors.separator,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${address.label}`}
                    disabled={busy}
                    onPress={() => openEdit(address)}
                    hitSlop={6}
                  >
                    <ZingoText
                      variant="bodySmall"
                      style={{ color: colors.brand700, fontWeight: "600" }}
                    >
                      Edit
                    </ZingoText>
                  </Pressable>
                  {!address.is_default ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Set ${address.label} as default`}
                      disabled={busy}
                      onPress={() => void handleSetDefault(address.id)}
                      hitSlop={6}
                    >
                      <ZingoText
                        variant="bodySmall"
                        style={{ color: colors.brand700, fontWeight: "600" }}
                      >
                        Set default
                      </ZingoText>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${address.label}`}
                    disabled={busy}
                    onPress={() => confirmDelete(address)}
                    hitSlop={6}
                    style={{}}
                  >
                    <ZingoText
                      variant="bodySmall"
                      style={{ color: colors.danger, fontWeight: "600" }}
                    >
                      Delete
                    </ZingoText>
                  </Pressable>
                </View>
              </ZingoCard>
            );
          })}
        </View>

        <ZingoText variant="caption" tone="subtle" style={{ paddingHorizontal: 4 }}>
          {serviceAreas.length > 0
            ? `Deliveries currently operate in ${serviceAreas
                .map((area) => `${area.name}, ${area.city}`)
                .join("; ")}.`
            : "Delivery areas are not configured yet."}
        </ZingoText>
      </ZingoScrollScreen>

      {sheetVisible ? (
        <AddressFormSheet
          key={initialForm.id ?? "new-address"}
          visible={sheetVisible}
          initial={initialForm}
          serviceAreas={serviceAreas}
          onClose={() => setSheetVisible(false)}
          onSaved={handleSaved}
        />
      ) : null}
    </>
  );
}
