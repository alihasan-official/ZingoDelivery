import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { DH_DEFAULT_FEE_CONFIG, type DhFeeConfig } from "@zingodelivery/domain";

import { useAuth } from "@/auth/AuthProvider";
import { errorMessage } from "@/lib/errors";
import {
  loadCustomerAddresses,
  loadCustomerProfile,
  loadPricingConfig,
  loadServiceAreas,
} from "./api";
import type {
  CustomerAddress,
  CustomerProfile,
  ServiceAreaRow,
} from "./types";

type CustomerContextValue = {
  profile: CustomerProfile | null;
  addresses: CustomerAddress[];
  serviceAreas: ServiceAreaRow[];
  pricing: DhFeeConfig;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const CustomerContext = createContext<CustomerContextValue | null>(null);

export function CustomerProvider({ children }: { children: ReactNode }) {
  const { session, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaRow[]>([]);
  const [pricing, setPricing] = useState<DhFeeConfig>(DH_DEFAULT_FEE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const userId = session?.user.id ?? null;

  const load = useCallback(
    async (mode: "initial" | "refresh", active: () => boolean = () => true) => {
      const currentRequest = ++requestId.current;
      if (!userId) {
        if (active()) {
          setProfile(null);
          setAddresses([]);
          setServiceAreas([]);
          setPricing(DH_DEFAULT_FEE_CONFIG);
          setError(null);
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      if (mode === "refresh") {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      const metadataName = session?.user.user_metadata?.full_name;
      const metadataPhone = session?.user.user_metadata?.phone;
      const [profileResult, addressResult, areaResult, pricingResult] =
        await Promise.allSettled([
          loadCustomerProfile(userId, {
            fullName: typeof metadataName === "string" ? metadataName : null,
            phone:
              typeof metadataPhone === "string"
                ? metadataPhone
                : session?.user.phone ?? null,
          }),
          loadCustomerAddresses(userId),
          loadServiceAreas(),
          loadPricingConfig(),
        ]);
      if (!active() || currentRequest !== requestId.current) {
        return;
      }
      if (addressResult.status === "fulfilled") {
        setAddresses(addressResult.value);
      }
      if (areaResult.status === "fulfilled") {
        setServiceAreas(areaResult.value);
      }
      if (pricingResult.status === "fulfilled") {
        setPricing(pricingResult.value);
      }
      if (profileResult.status === "fulfilled") {
        setProfile(profileResult.value);
        setError(null);
      } else {
        setProfile(null);
        setError(
          errorMessage(
            profileResult.reason,
            "Couldn't load your customer profile.",
          ),
        );
      }
      setLoading(false);
      setRefreshing(false);
    },
    [session?.user.phone, session?.user.user_metadata, userId],
  );

  useEffect(() => {
    let active = true;
    if (authLoading) {
      return () => {
        active = false;
      };
    }
    void load("initial", () => active);
    return () => {
      active = false;
    };
  }, [authLoading, load]);

  const refresh = useCallback(async () => {
    await load("refresh");
  }, [load]);

  const value = useMemo<CustomerContextValue>(
    () => ({
      profile,
      addresses,
      serviceAreas,
      pricing,
      loading,
      refreshing,
      error,
      refresh,
    }),
    [
      profile,
      addresses,
      serviceAreas,
      pricing,
      loading,
      refreshing,
      error,
      refresh,
    ],
  );

  return (
    <CustomerContext.Provider value={value}>
      {children}
    </CustomerContext.Provider>
  );
}

export function useCustomer(): CustomerContextValue {
  const context = useContext(CustomerContext);
  if (!context) {
    throw new Error("useCustomer must be used inside CustomerProvider");
  }
  return context;
}
