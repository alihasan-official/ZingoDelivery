import * as Haptics from "expo-haptics";
import * as SecureStore from "expo-secure-store";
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
import { AppState } from "react-native";

import { useAuth } from "@/auth/AuthProvider";
import { RIDER_DEFAULTS } from "@/config";
import {
  emptyEarningsSummary,
  emptyMyOrders,
  emptyPayouts,
  emptyStats,
  fetchRiderProfile,
  fetchZoneName,
  loadLiveSnapshot,
  loadNotifications,
  loadSummarySnapshot,
  markAllNotificationsRead as apiMarkAllNotificationsRead,
  markNotificationRead as apiMarkNotificationRead,
  updateRiderAvailability,
} from "@/rider/api";
import {
  attachDistance,
  attachTripDistance,
  haversineKm,
} from "@/rider/geo";
import { dataEqual, sameSet } from "@/rider/equality";
import {
  ensureBackgroundRiderTracking,
  getCurrentFix,
  getForegroundPermission,
  markActiveWorkStored,
  publishRiderLocation,
  requestBackgroundPermission,
  requestBackgroundRiderTracking,
  requestForegroundPermission,
  stopBackgroundRiderTracking,
  watchRiderLocation,
  type RiderFix,
} from "@/rider/location";
import {
  configureNotifications,
  notifyNewNearbyOffers,
  requestNotificationPermission,
} from "@/rider/notifications";
import type {
  ActionResult,
  Coords,
  OrderWithDistance,
  RiderEarningsSummary,
  RiderLocationState,
  RiderMyOrdersPayload,
  RiderNotificationRow,
  RiderPayouts,
  RiderPrefs,
  RiderProfile,
  RiderStats,
  RiderTrip,
  ToastMessage,
  ToastTone,
  TripWithDistance,
} from "@/rider/types";

const PREFS_STORAGE_KEY = "zingo_rider_prefs_v1";
const SUMMARY_REFRESH_MS = 60_000;

function deliverySignature(mine: RiderMyOrdersPayload): string {
  const activeIds = mine.active.map((order) => order.id).sort();
  const deliveredIds = mine.delivered_today
    .map((order) => order.id)
    .sort();
  return `${activeIds.join(",")}|${deliveredIds.join(",")}`;
}

export type AccessState =
  | "loading"
  | "signed_out"
  | "not_rider"
  | "inactive"
  | "ready"
  | "error";

const DEFAULT_PREFS: RiderPrefs = {
  radiusKm: RIDER_DEFAULTS.radiusKm,
  alertsEnabled: true,
  soundEnabled: true,
  vibrationEnabled: true,
  showAllWhenNoLocation: false,
};

const IDLE_LOCATION: RiderLocationState = {
  status: "idle",
  coords: null,
  accuracy_meters: null,
  updated_at: null,
  error: null,
  backgroundActive: false,
};

function parseStoredPrefs(value: string | null): RiderPrefs {
  if (!value) {
    return DEFAULT_PREFS;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return DEFAULT_PREFS;
    }
    const record = parsed as { [key: string]: unknown };
    const radiusRaw = record.radiusKm;
    const radiusKm =
      typeof radiusRaw === "number" &&
      Number.isFinite(radiusRaw) &&
      radiusRaw >= RIDER_DEFAULTS.minRadiusKm &&
      radiusRaw <= RIDER_DEFAULTS.maxRadiusKm
        ? radiusRaw
        : DEFAULT_PREFS.radiusKm;
    return {
      radiusKm,
      alertsEnabled:
        typeof record.alertsEnabled === "boolean"
          ? record.alertsEnabled
          : DEFAULT_PREFS.alertsEnabled,
      soundEnabled:
        typeof record.soundEnabled === "boolean"
          ? record.soundEnabled
          : DEFAULT_PREFS.soundEnabled,
      vibrationEnabled:
        typeof record.vibrationEnabled === "boolean"
          ? record.vibrationEnabled
          : DEFAULT_PREFS.vibrationEnabled,
      showAllWhenNoLocation:
        typeof record.showAllWhenNoLocation === "boolean"
          ? record.showAllWhenNoLocation
          : DEFAULT_PREFS.showAllWhenNoLocation,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

type RiderContextValue = {
  access: AccessState;
  profile: RiderProfile | null;
  profileError: string | null;
  zoneName: string | null;
  reloadProfile: () => void;

  pool: OrderWithDistance[];
  rawPoolCount: number;
  openTrips: TripWithDistance[];
  mine: RiderMyOrdersPayload;
  payouts: RiderPayouts;
  activeTrip: RiderTrip | null;
  earnings: RiderEarningsSummary;
  stats: RiderStats;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  summaryReady: boolean;
  deliveryVersion: number;
  refresh: (silent?: boolean) => Promise<void>;
  refreshSummary: (silent?: boolean) => Promise<void>;

  prefs: RiderPrefs;
  updatePrefs: (patch: Partial<RiderPrefs>) => void;

  location: RiderLocationState;
  refreshLocation: () => Promise<Coords | null>;
  enableBackgroundLocation: () => Promise<boolean>;

  dutyBusy: boolean;
  setDuty: (available: boolean) => Promise<ActionResult>;

  freshIds: ReadonlySet<string>;
  offers: OrderWithDistance[];
  offerOrder: OrderWithDistance | null;
  dismissOffer: (orderId: string) => void;
  completeOffer: (orderId: string) => void;

  notifications: RiderNotificationRow[];
  unreadCount: number;
  reloadNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  toast: ToastMessage | null;
  showToast: (tone: ToastTone, message: string) => void;

  signOut: () => Promise<void>;
};

const RiderContext = createContext<RiderContextValue | null>(null);

export function RiderProvider({ children }: { children: ReactNode }) {
  const { session, loading: authLoading, signOut } = useAuth();
  const userId = session?.user.id ?? null;

  const [access, setAccess] = useState<AccessState>("loading");
  const [profile, setProfile] = useState<RiderProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNonce, setProfileNonce] = useState(0);
  const [zoneName, setZoneName] = useState<string | null>(null);

  const [pool, setPool] = useState<OrderWithDistance[]>([]);
  const [rawPoolCount, setRawPoolCount] = useState(0);
  const [openTrips, setOpenTrips] = useState<TripWithDistance[]>([]);
  const [mine, setMine] = useState<RiderMyOrdersPayload>(() => emptyMyOrders());
  const [payouts, setPayouts] = useState<RiderPayouts>(() => emptyPayouts());
  const [activeTrip, setActiveTrip] = useState<RiderTrip | null>(null);
  const [earnings, setEarnings] = useState<RiderEarningsSummary>(() =>
    emptyEarningsSummary(),
  );
  const [stats, setStats] = useState<RiderStats>(() => emptyStats());
  const [dataLoading, setDataLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [summaryReady, setSummaryReady] = useState(false);
  const [deliveryVersion, setDeliveryVersion] = useState(0);

  const [prefs, setPrefs] = useState<RiderPrefs>(DEFAULT_PREFS);
  const [location, setLocation] = useState<RiderLocationState>(IDLE_LOCATION);
  const [dutyBusy, setDutyBusy] = useState(false);

  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(() => new Set());
  const [offers, setOffersState] = useState<OrderWithDistance[]>([]);
  const [notifications, setNotifications] = useState<RiderNotificationRow[]>([]);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // -------------------------------------------------------------------------
  // Refs (latest values for async callbacks and polling)
  // -------------------------------------------------------------------------
  const accessRef = useRef<AccessState>("loading");
  const profileRef = useRef<RiderProfile | null>(null);
  const prefsRef = useRef<RiderPrefs>(DEFAULT_PREFS);
  const coordsRef = useRef<Coords | null>(null);
  const activeWorkRef = useRef(false);
  const shouldTrackRef = useRef(false);
  const trackingWantedRef = useRef(false);
  const trackingGenerationRef = useRef(0);
  const trackingStartingRef = useRef(false);
  const watchActiveRef = useRef(false);
  const stopWatcherRef = useRef<(() => void) | null>(null);
  const promptBackgroundRef = useRef(false);
  const lastPublishedRef = useRef<{ coords: Coords; at: number } | null>(null);
  const lastFixCapturedAtRef = useRef(0);
  const locationRefreshRef = useRef<{ coords: Coords; at: number } | null>(
    null,
  );

  const initializedRef = useRef(false);
  const knownPoolIdsRef = useRef<Set<string>>(new Set());
  const knownTripIdsRef = useRef<Set<string>>(new Set());
  const dismissedIdsRef = useRef<Set<string>>(new Set());
  const seenAtRef = useRef<Map<string, number>>(new Map());
  const offersRef = useRef<OrderWithDistance[]>([]);
  const livePromiseRef = useRef<Promise<boolean> | null>(null);
  const liveRerunRef = useRef(false);
  const summaryPromiseRef = useRef<Promise<boolean> | null>(null);
  const summaryRerunRef = useRef(false);
  const summaryReadyRef = useRef(false);
  const lastSummaryAtRef = useRef(0);
  const deliverySignatureRef = useRef("");
  const syncLiveRef = useRef<() => Promise<boolean>>(async () => false);
  const syncSummaryRef = useRef<() => Promise<boolean>>(async () => false);
  const dataGenerationRef = useRef(0);
  const dutyBusyRef = useRef(false);
  const hasLoadedRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyAccess = useCallback((next: AccessState) => {
    accessRef.current = next;
    setAccess(next);
  }, []);

  const applyProfile = useCallback((next: RiderProfile | null) => {
    profileRef.current = next;
    setProfile(next);
  }, []);

  const applyOffers = useCallback(
    (updater: (prev: OrderWithDistance[]) => OrderWithDistance[]) => {
      const next = updater(offersRef.current);
      offersRef.current = next;
      setOffersState(next);
    },
    [],
  );

  const showToast = useCallback((tone: ToastTone, message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), tone, message });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4800);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      stopWatcherRef.current?.();
      trackingWantedRef.current = false;
      void stopBackgroundRiderTracking();
    },
    [],
  );

  useEffect(() => {
    void configureNotifications();
  }, []);

  // -------------------------------------------------------------------------
  // Persisted preferences
  // -------------------------------------------------------------------------
  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(PREFS_STORAGE_KEY)
      .then((stored) => {
        if (!active) {
          return;
        }
        const parsed = parseStoredPrefs(stored);
        prefsRef.current = parsed;
        setPrefs(parsed);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<RiderPrefs>) => {
    const next: RiderPrefs = { ...prefsRef.current, ...patch };
    next.alertsEnabled = Boolean(next.alertsEnabled);
    next.soundEnabled = Boolean(next.soundEnabled);
    next.vibrationEnabled = Boolean(next.vibrationEnabled);
    next.showAllWhenNoLocation = Boolean(next.showAllWhenNoLocation);
    next.radiusKm = Math.min(
      RIDER_DEFAULTS.maxRadiusKm,
      Math.max(RIDER_DEFAULTS.minRadiusKm, next.radiusKm),
    );
    prefsRef.current = next;
    setPrefs(next);
    void SecureStore.setItemAsync(
      PREFS_STORAGE_KEY,
      JSON.stringify(next),
    ).catch(() => undefined);
  }, []);

  // -------------------------------------------------------------------------
  // Profile / access
  // -------------------------------------------------------------------------
  const resetRiderData = useCallback(() => {
    // Invalidate any in-flight snapshot so a signed-out or switched account
    // never receives the previous rider's deliveries.
    dataGenerationRef.current += 1;
    lastFixCapturedAtRef.current = 0;
    hasLoadedRef.current = false;
    initializedRef.current = false;
    knownPoolIdsRef.current = new Set();
    knownTripIdsRef.current = new Set();
    dismissedIdsRef.current = new Set();
    seenAtRef.current = new Map();
    offersRef.current = [];
    livePromiseRef.current = null;
    liveRerunRef.current = false;
    summaryPromiseRef.current = null;
    summaryRerunRef.current = false;
    summaryReadyRef.current = false;
    lastSummaryAtRef.current = 0;
    deliverySignatureRef.current = "";
    setOffersState([]);
    setFreshIds(new Set());
    setPool([]);
    setRawPoolCount(0);
    setOpenTrips([]);
    setMine(emptyMyOrders());
    setPayouts(emptyPayouts());
    setActiveTrip(null);
    setEarnings(emptyEarningsSummary());
    setStats(emptyStats());
    setNotifications([]);
    setError(null);
    setLastSyncedAt(null);
    setSummaryReady(false);
    setDeliveryVersion(0);
    setRefreshing(false);
    setLocation(IDLE_LOCATION);
    coordsRef.current = null;
    lastPublishedRef.current = null;
    lastFixCapturedAtRef.current = 0;
    setDataLoading(true);
  }, []);

  useEffect(() => {
    if (authLoading) {
      return;
    }
    let cancelled = false;
    if (!userId) {
      applyProfile(null);
      applyAccess("signed_out");
      setProfileError(null);
      setZoneName(null);
      resetRiderData();
      return;
    }

    applyAccess("loading");
    setProfileError(null);
    setZoneName(null);
    resetRiderData();

    fetchRiderProfile(userId)
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (result.error) {
          setProfileError(result.error);
          applyProfile(null);
          applyAccess("error");
          return;
        }
        const nextProfile = result.profile;
        if (!nextProfile) {
          setProfileError(
            "No Zingo profile was found for this account. Ask the admin team to create your rider access.",
          );
          applyProfile(null);
          applyAccess("not_rider");
          return;
        }
        applyProfile(nextProfile);
        if (nextProfile.role !== "rider") {
          applyAccess("not_rider");
          return;
        }
        if (!nextProfile.is_active) {
          applyAccess("inactive");
          return;
        }
        applyAccess("ready");
        if (nextProfile.default_zone_id) {
          fetchZoneName(nextProfile.default_zone_id)
            .then((zone) => {
              if (!cancelled && zone) {
                setZoneName(zone.name);
              }
            })
            .catch(() => undefined);
        }
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setProfileError("Could not load your rider profile. Check your connection.");
        applyProfile(null);
        applyAccess("error");
      });

    return () => {
      cancelled = true;
    };
  }, [userId, authLoading, profileNonce, applyAccess, applyProfile, resetRiderData]);

  const reloadProfile = useCallback(() => {
    setProfileNonce((value) => value + 1);
  }, []);

  // -------------------------------------------------------------------------
  // Location tracking
  // -------------------------------------------------------------------------
  const handleFix = useCallback((fix: RiderFix) => {
    if (!trackingWantedRef.current) {
      return;
    }
    // Cached/last-known fixes can arrive after a newer live fix (for example
    // when the app resumes). Never move the rider, or the server, backwards.
    if (fix.capturedAt < lastFixCapturedAtRef.current) {
      return;
    }
    lastFixCapturedAtRef.current = fix.capturedAt;

    const nextCoords: Coords = { lat: fix.lat, lng: fix.lng };
    coordsRef.current = nextCoords;
    setLocation((prev) => ({
      ...prev,
      status: "ok",
      coords: nextCoords,
      accuracy_meters: fix.accuracy,
      updated_at: fix.capturedAt,
      error: null,
    }));

    if (!activeWorkRef.current) {
      return;
    }
    const now = Date.now();
    const last = lastPublishedRef.current;
    const movedMeters = last
      ? haversineKm(last.coords, nextCoords) * 1000
      : Number.POSITIVE_INFINITY;
    if (
      last &&
      now - last.at < RIDER_DEFAULTS.locationPublishIntervalMs &&
      movedMeters < RIDER_DEFAULTS.locationMinDistanceMeters
    ) {
      return;
    }
    lastPublishedRef.current = { coords: nextCoords, at: now };
    void publishRiderLocation(fix).then((result) => {
      if (!result.ok) {
        // "No active delivery" can race with the final delivery completing;
        // retry on the next fix instead of surfacing a transient error.
        lastPublishedRef.current = null;
        return;
      }
      if (
        !result.accepted &&
        result.reason !== "stale_capture" &&
        result.reason !== "stale_sequence"
      ) {
        lastPublishedRef.current = null;
      }
    });
  }, []);

  const startTracking = useCallback(
    async (options: { requestPermission: boolean }) => {
      if (trackingStartingRef.current || watchActiveRef.current) {
        return;
      }
      trackingStartingRef.current = true;
      const generation = trackingGenerationRef.current;
      const isCurrent = () =>
        trackingWantedRef.current &&
        generation === trackingGenerationRef.current;

      setLocation((prev) => ({
        ...prev,
        status: prev.coords ? prev.status : "requesting",
        error: null,
      }));

      try {
        const permission = await getForegroundPermission();
        let granted = permission.granted;
        if (!granted && options.requestPermission && permission.canAskAgain) {
          const requested = await requestForegroundPermission();
          granted = requested.granted;
        }
        if (!isCurrent()) {
          return;
        }
        if (!granted) {
          setLocation((prev) => ({
            ...prev,
            status: "denied",
            error:
              "Location permission is off. Allow location access in system settings so nearby Zingo orders can appear.",
          }));
          return;
        }

        const subscription = await watchRiderLocation(
          (fix) => handleFix(fix),
          (message) => {
            setLocation((prev) => ({ ...prev, error: message }));
          },
        );
        if (!isCurrent()) {
          subscription?.remove();
          return;
        }
        if (subscription) {
          stopWatcherRef.current = () => subscription.remove();
          watchActiveRef.current = true;
        }
        lastPublishedRef.current = null;

        if (promptBackgroundRef.current) {
          promptBackgroundRef.current = false;
          const background = await requestBackgroundRiderTracking();
          if (isCurrent()) {
            setLocation((prev) => ({ ...prev, backgroundActive: background }));
          }
        } else {
          const background = await ensureBackgroundRiderTracking();
          if (isCurrent()) {
            setLocation((prev) => ({ ...prev, backgroundActive: background }));
          }
        }

        const current = await getCurrentFix();
        if (!isCurrent()) {
          return;
        }
        if (current.fix) {
          handleFix(current.fix);
        } else {
          setLocation((prev) => ({
            ...prev,
            status: prev.coords ? "ok" : "unavailable",
            error: prev.coords ? null : current.error,
          }));
        }
      } catch {
        if (isCurrent()) {
          setLocation((prev) => ({
            ...prev,
            status: "unavailable",
            error:
              "Could not start GPS tracking. Check that location services are on and try again.",
          }));
        }
      } finally {
        trackingStartingRef.current = false;
      }
    },
    [handleFix],
  );

  const enableBackgroundLocation = useCallback(async (): Promise<boolean> => {
    const granted = await requestBackgroundPermission();
    if (!granted) {
      setLocation((prev) => ({ ...prev, backgroundActive: false }));
      showToast(
        "info",
        "Allow background location in system settings so deliveries keep tracking with the screen locked.",
      );
      return false;
    }
    if (!shouldTrackRef.current) {
      // Permission is ready; the location service itself only starts when the
      // rider goes on duty or has active work.
      setLocation((prev) => ({ ...prev, backgroundActive: true }));
      showToast(
        "success",
        "Background location is allowed. It will start automatically when you go on duty or have an active delivery.",
      );
      return true;
    }
    const enabled = await ensureBackgroundRiderTracking();
    setLocation((prev) => ({ ...prev, backgroundActive: enabled }));
    if (!enabled) {
      showToast(
        "info",
        "Background location is allowed but could not start right now. Try again from the Home tab.",
      );
    }
    return enabled;
  }, [showToast]);

  const refreshLocation = useCallback(async (): Promise<Coords | null> => {
    const permission = await getForegroundPermission();
    let granted = permission.granted;
    if (!granted && permission.canAskAgain) {
      const requested = await requestForegroundPermission();
      granted = requested.granted;
    }
    if (!granted) {
      setLocation((prev) => ({
        ...prev,
        status: "denied",
        error:
          "Location permission is required to find nearby orders. Enable it in system settings, then tap Update location.",
      }));
      return null;
    }
    setLocation((prev) => ({
      ...prev,
      status: prev.coords ? prev.status : "requesting",
      error: null,
    }));
    const result = await getCurrentFix();
    if (result.fix) {
      handleFix(result.fix);
      if (shouldTrackRef.current && !watchActiveRef.current) {
        void startTracking({ requestPermission: false });
      }
      // handleFix ignores a cached fix older than the current one, so return
      // the live coordinates actually held by the provider.
      return coordsRef.current;
    }
    setLocation((prev) => ({
      ...prev,
      status: prev.coords ? "ok" : "unavailable",
      error: result.error,
    }));
    return null;
  }, [handleFix, startTracking]);

  // -------------------------------------------------------------------------
  // Data refresh
  // -------------------------------------------------------------------------
  const triggerOfferAlert = useCallback(
    (
      orders: OrderWithDistance[],
      tripCount: number,
      currentPrefs: RiderPrefs,
    ) => {
      if (!currentPrefs.alertsEnabled) {
        return;
      }
      if (currentPrefs.vibrationEnabled) {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => undefined);
      }
      let nearest: number | null = null;
      for (const order of orders) {
        if (order.nearest_distance_km === null) {
          continue;
        }
        if (nearest === null || order.nearest_distance_km < nearest) {
          nearest = order.nearest_distance_km;
        }
      }
      const payout = orders.reduce((sum, order) => sum + order.rider_cost, 0);
      void notifyNewNearbyOffers(
        {
          count: orders.length + tripCount,
          firstOrderNumber: orders[0]?.order_number ?? null,
          nearestKm: nearest,
          payout,
        },
        currentPrefs.soundEnabled,
        currentPrefs.vibrationEnabled,
      );
    },
    [],
  );

  const refreshRef = useRef<(silent?: boolean) => Promise<void>>(
    async () => undefined,
  );
  const refreshSummaryRef = useRef<(silent?: boolean) => Promise<void>>(
    async () => undefined,
  );

  const runLiveOnce = useCallback(async (): Promise<boolean> => {
    if (!userId || accessRef.current !== "ready") {
      return false;
    }
    const requestGeneration = dataGenerationRef.current;
    try {
      const riderCoords = coordsRef.current;
      const currentPrefs = prefsRef.current;
      const onlineNow = profileRef.current?.is_available === true;

      const [snapshot, notificationsResult] = await Promise.all([
        loadLiveSnapshot(),
        loadNotifications(userId),
      ]);
      if (requestGeneration !== dataGenerationRef.current) {
        // Access changed (sign-out, profile reset or account switch) while
        // the snapshot was in flight; discard it instead of leaking data.
        return false;
      }
      const now = Date.now();

      const annotatedPool = onlineNow
        ? snapshot.pool
            .map((order) =>
              attachDistance(order, riderCoords, currentPrefs.radiusKm),
            )
            .filter((order) => {
              if (riderCoords) {
                return order.in_radius;
              }
              return currentPrefs.showAllWhenNoLocation;
            })
            .sort((a, b) => {
              const distanceA = a.nearest_distance_km ?? Number.POSITIVE_INFINITY;
              const distanceB = b.nearest_distance_km ?? Number.POSITIVE_INFINITY;
              if (distanceA !== distanceB) {
                return distanceA - distanceB;
              }
              return a.created_at.localeCompare(b.created_at);
            })
        : [];

      const annotatedTrips = onlineNow
        ? snapshot.openTrips
            .map((trip) =>
              attachTripDistance(trip, riderCoords, currentPrefs.radiusKm),
            )
            .filter((trip) =>
              riderCoords
                ? trip.in_radius
                : currentPrefs.showAllWhenNoLocation,
            )
            .sort((a, b) => {
              const distanceA = a.distance_km ?? Number.POSITIVE_INFINITY;
              const distanceB = b.distance_km ?? Number.POSITIVE_INFINITY;
              if (distanceA !== distanceB) {
                return distanceA - distanceB;
              }
              return a.created_at.localeCompare(b.created_at);
            })
        : [];

      if (!onlineNow) {
        initializedRef.current = false;
        knownPoolIdsRef.current = new Set();
        knownTripIdsRef.current = new Set();
        seenAtRef.current = new Map();
        if (offersRef.current.length > 0) {
          applyOffers(() => []);
        }
      }

      // Wait for a location fix (or the explicit no-GPS fallback) before
      // treating the pool snapshot as the baseline, so going online does not
      // alert on every pre-existing order once GPS arrives.
      const baselineReady =
        onlineNow &&
        (riderCoords !== null || currentPrefs.showAllWhenNoLocation);
      const isInitialSnapshot = !initializedRef.current || !baselineReady;
      const seenAt = seenAtRef.current;
      const fresh = new Set<string>();
      for (const order of annotatedPool) {
        if (!seenAt.has(order.id)) {
          seenAt.set(order.id, isInitialSnapshot ? -1 : now);
        }
        const seen = seenAt.get(order.id) ?? -1;
        if (seen >= 0 && now - seen < RIDER_DEFAULTS.offerHighlightMs) {
          fresh.add(order.id);
        }
      }
      for (const trip of annotatedTrips) {
        if (!seenAt.has(trip.id)) {
          seenAt.set(trip.id, isInitialSnapshot ? -1 : now);
        }
        const seen = seenAt.get(trip.id) ?? -1;
        if (seen >= 0 && now - seen < RIDER_DEFAULTS.offerHighlightMs) {
          fresh.add(trip.id);
        }
      }
      if (seenAt.size > 400) {
        for (const [key, seen] of seenAt) {
          if (now - seen > 30 * 60 * 1000 || seen < 0) {
            seenAt.delete(key);
          }
        }
      }
      setFreshIds((prev) => (sameSet(prev, fresh) ? prev : fresh));

      const newlyDiscoveredOrders = baselineReady
        ? annotatedPool.filter(
            (order) =>
              !knownPoolIdsRef.current.has(order.id) &&
              !dismissedIdsRef.current.has(order.id),
          )
        : [];
      const newlyDiscoveredTrips = baselineReady
        ? annotatedTrips.filter(
            (trip) => !knownTripIdsRef.current.has(trip.id),
          )
        : [];
      if (baselineReady) {
        // Keep the previous baseline while waiting for GPS again so a
        // temporary location drop does not re-alert every known order.
        knownPoolIdsRef.current = new Set(
          annotatedPool.map((order) => order.id),
        );
        knownTripIdsRef.current = new Set(
          annotatedTrips.map((trip) => trip.id),
        );
      }

      if (baselineReady) {
        initializedRef.current = true;
      }
      if (
        !isInitialSnapshot &&
        onlineNow &&
        (newlyDiscoveredOrders.length > 0 || newlyDiscoveredTrips.length > 0)
      ) {
        if (currentPrefs.alertsEnabled && newlyDiscoveredOrders.length > 0) {
          applyOffers((prev) => [
            ...prev,
            ...newlyDiscoveredOrders.filter(
              (order) => !prev.some((existing) => existing.id === order.id),
            ),
          ]);
        }
        triggerOfferAlert(
          newlyDiscoveredOrders,
          newlyDiscoveredTrips.length,
          currentPrefs,
        );
      }

      setPool((prev) =>
        dataEqual(prev, annotatedPool) ? prev : annotatedPool,
      );
      setRawPoolCount((prev) =>
        prev === snapshot.pool.length ? prev : snapshot.pool.length,
      );
      setOpenTrips((prev) =>
        dataEqual(prev, annotatedTrips) ? prev : annotatedTrips,
      );
      const nextMine = snapshot.mine;
      const nextSignature = deliverySignature(nextMine);
      if (
        deliverySignatureRef.current !== "" &&
        deliverySignatureRef.current !== nextSignature
      ) {
        setDeliveryVersion((value) => value + 1);
      }
      deliverySignatureRef.current = nextSignature;
      setMine((prev) => (dataEqual(prev, nextMine) ? prev : nextMine));
      setPayouts((prev) =>
        dataEqual(prev, snapshot.payouts) ? prev : snapshot.payouts,
      );
      setActiveTrip((prev) =>
        dataEqual(prev, snapshot.activeTrip) ? prev : snapshot.activeTrip,
      );
      setError(snapshot.error);
      if (!notificationsResult.error) {
        setNotifications((prev) =>
          dataEqual(prev, notificationsResult.data)
            ? prev
            : notificationsResult.data,
        );
      }
      setLastSyncedAt(now);
      return true;
    } catch {
      if (requestGeneration === dataGenerationRef.current) {
        setError(
          "Could not refresh deliveries. Check your connection and try again.",
        );
      }
      return false;
    }
  }, [userId, applyOffers, triggerOfferAlert]);

  const runLive = useCallback((): Promise<boolean> => {
    if (livePromiseRef.current) {
      liveRerunRef.current = true;
      return livePromiseRef.current;
    }
    let cycle: Promise<boolean> | null = null;
    cycle = (async () => {
      let ok = await runLiveOnce();
      while (liveRerunRef.current && livePromiseRef.current === cycle) {
        liveRerunRef.current = false;
        if (accessRef.current !== "ready" || !userId) {
          break;
        }
        ok = await runLiveOnce();
      }
      return ok;
    })().finally(() => {
      if (livePromiseRef.current === cycle) {
        livePromiseRef.current = null;
        liveRerunRef.current = false;
      }
      if (!hasLoadedRef.current) {
        hasLoadedRef.current = true;
        setDataLoading(false);
        setRefreshing(false);
      }
    });
    livePromiseRef.current = cycle;
    return cycle;
  }, [runLiveOnce, userId]);

  const runSummaryOnce = useCallback(async (): Promise<boolean> => {
    if (!userId || accessRef.current !== "ready") {
      return false;
    }
    const requestGeneration = dataGenerationRef.current;
    try {
      const summary = await loadSummarySnapshot();
      if (requestGeneration !== dataGenerationRef.current) {
        return false;
      }
      lastSummaryAtRef.current = Date.now();
      if (summary.earnings) {
        const nextEarnings = summary.earnings;
        setEarnings((prev) =>
          dataEqual(prev, nextEarnings) ? prev : nextEarnings,
        );
      }
      if (summary.stats) {
        const nextStats = summary.stats;
        setStats((prev) => (dataEqual(prev, nextStats) ? prev : nextStats));
      }
      if (summary.error) {
        setError((prev) => prev ?? summary.error);
      }
      if (!summaryReadyRef.current) {
        summaryReadyRef.current = true;
        setSummaryReady(true);
      }
      return true;
    } catch {
      return false;
    }
  }, [userId]);

  const runSummary = useCallback((): Promise<boolean> => {
    if (summaryPromiseRef.current) {
      summaryRerunRef.current = true;
      return summaryPromiseRef.current;
    }
    let cycle: Promise<boolean> | null = null;
    cycle = (async () => {
      let ok = await runSummaryOnce();
      while (summaryRerunRef.current && summaryPromiseRef.current === cycle) {
        summaryRerunRef.current = false;
        if (accessRef.current !== "ready" || !userId) {
          break;
        }
        ok = await runSummaryOnce();
      }
      return ok;
    })().finally(() => {
      if (summaryPromiseRef.current === cycle) {
        summaryPromiseRef.current = null;
        summaryRerunRef.current = false;
      }
    });
    summaryPromiseRef.current = cycle;
    return cycle;
  }, [runSummaryOnce, userId]);

  const refresh = useCallback(
    async (silent = false) => {
      if (!userId || accessRef.current !== "ready") {
        return;
      }
      if (!silent) {
        setRefreshing(true);
      }
      try {
        await Promise.all([runLive(), runSummary()]);
      } finally {
        if (!silent) {
          setRefreshing(false);
        }
      }
    },
    [userId, runLive, runSummary],
  );

  const refreshSummary = useCallback(
    async (silent = false) => {
      if (!userId || accessRef.current !== "ready") {
        return;
      }
      if (!silent) {
        setRefreshing(true);
      }
      try {
        await runSummary();
      } finally {
        if (!silent) {
          setRefreshing(false);
        }
      }
    },
    [userId, runSummary],
  );

  useEffect(() => {
    refreshRef.current = refresh;
    refreshSummaryRef.current = refreshSummary;
    syncLiveRef.current = runLive;
    syncSummaryRef.current = runSummary;
  }, [refresh, refreshSummary, runLive, runSummary]);

  // -------------------------------------------------------------------------
  // Duty toggle
  // -------------------------------------------------------------------------
  const setDuty = useCallback(
    async (available: boolean): Promise<ActionResult> => {
      if (dutyBusyRef.current) {
        return {
          ok: false,
          message: "Your duty status is already updating. Please wait a moment.",
        };
      }
      if (!userId || accessRef.current !== "ready") {
        return {
          ok: false,
          message: "Sign in with an active rider account first.",
        };
      }
      dutyBusyRef.current = true;
      setDutyBusy(true);
      try {
        if (available) {
          const permission = await getForegroundPermission();
          let granted = permission.granted;
          if (!granted && permission.canAskAgain) {
            const requested = await requestForegroundPermission();
            granted = requested.granted;
          }
          if (!granted) {
            return {
              ok: false,
              message:
                "Location permission is required to go online and see nearby orders. Allow location access in system settings and try again.",
            };
          }
          const result = await updateRiderAvailability(userId, true);
          if (!result.ok) {
            return result;
          }
          initializedRef.current = false;
          knownPoolIdsRef.current = new Set();
          knownTripIdsRef.current = new Set();
          dismissedIdsRef.current = new Set();
          seenAtRef.current = new Map();
          promptBackgroundRef.current = true;
          applyProfile(
            profileRef.current
              ? { ...profileRef.current, is_available: true }
              : null,
          );
          void requestNotificationPermission();
          return result;
        }

        const result = await updateRiderAvailability(userId, false);
        if (result.ok) {
          applyProfile(
            profileRef.current
              ? { ...profileRef.current, is_available: false }
              : null,
          );
          initializedRef.current = false;
          knownPoolIdsRef.current = new Set();
          knownTripIdsRef.current = new Set();
          dismissedIdsRef.current = new Set();
          seenAtRef.current = new Map();
          applyOffers(() => []);
          setPool([]);
          setRawPoolCount(0);
          setOpenTrips([]);
          setFreshIds(new Set());
          return activeWorkRef.current
            ? {
                ok: true,
                message:
                  "You are off duty. Active deliveries keep sharing your location until they are completed.",
              }
            : result;
        }
        return result;
      } finally {
        dutyBusyRef.current = false;
        setDutyBusy(false);
      }
    },
    [userId, applyOffers, applyProfile],
  );

  // -------------------------------------------------------------------------
  // Background work flag
  // -------------------------------------------------------------------------
  const hasActiveWork =
    mine.active.length > 0 || activeTrip !== null;
  useEffect(() => {
    activeWorkRef.current = hasActiveWork;
    void markActiveWorkStored(hasActiveWork);
  }, [hasActiveWork]);

  // -------------------------------------------------------------------------
  // Tracking lifecycle: track while online (nearby search) or with active work
  // -------------------------------------------------------------------------
  const online = access === "ready" && profile?.is_available === true;
  const shouldTrack =
    access === "ready" && (online || hasActiveWork);
  shouldTrackRef.current = shouldTrack;

  // Ask for notification permission once the rider is actually on duty
  // (covers sessions restored as already online without a toggle press).
  useEffect(() => {
    if (online) {
      void requestNotificationPermission();
    }
  }, [online]);

  useEffect(() => {
    trackingGenerationRef.current += 1;
    trackingWantedRef.current = shouldTrack && Boolean(userId);
    if (!trackingWantedRef.current) {
      stopWatcherRef.current?.();
      stopWatcherRef.current = null;
      watchActiveRef.current = false;
      trackingStartingRef.current = false;
      lastPublishedRef.current = null;
      coordsRef.current = null;
      setLocation(IDLE_LOCATION);
      void stopBackgroundRiderTracking();
      return;
    }
    void startTracking({ requestPermission: false });
    return () => {
      trackingGenerationRef.current += 1;
      trackingWantedRef.current = false;
      stopWatcherRef.current?.();
      stopWatcherRef.current = null;
      watchActiveRef.current = false;
      trackingStartingRef.current = false;
    };
  }, [shouldTrack, userId, startTracking]);

  // -------------------------------------------------------------------------
  // Polling + initial load + app foreground resume
  // -------------------------------------------------------------------------
  const shouldPoll = access === "ready" && (online || hasActiveWork);

  useEffect(() => {
    if (access !== "ready" || !userId) {
      return;
    }
    void refreshRef.current(hasLoadedRef.current);
    if (!shouldPoll) {
      return;
    }
    const interval = setInterval(() => {
      if (AppState.currentState === "active") {
        void syncLiveRef.current();
        if (Date.now() - lastSummaryAtRef.current >= SUMMARY_REFRESH_MS) {
          void syncSummaryRef.current();
        }
      }
    }, RIDER_DEFAULTS.pollIntervalMs);
    return () => {
      clearInterval(interval);
    };
  }, [access, userId, shouldPoll, online, hasActiveWork, prefs.radiusKm]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        return;
      }
      if (accessRef.current === "ready") {
        void syncLiveRef.current();
        if (Date.now() - lastSummaryAtRef.current >= SUMMARY_REFRESH_MS) {
          void syncSummaryRef.current();
        }
      }
      if (trackingWantedRef.current && !watchActiveRef.current) {
        void startTracking({ requestPermission: false });
      }
    });
    return () => {
      subscription.remove();
    };
  }, [startTracking]);

  // Refresh the nearby pool as soon as the rider's position changes enough.
  useEffect(() => {
    if (access !== "ready" || !online || !location.coords) {
      return;
    }
    const now = Date.now();
    const last = locationRefreshRef.current;
    const current = location.coords;
    if (
      last &&
      now - last.at < 4000 &&
      haversineKm(last.coords, current) < 0.15
    ) {
      return;
    }
    locationRefreshRef.current = { coords: current, at: now };
    void syncLiveRef.current();
  }, [location.coords, online, access]);

  // -------------------------------------------------------------------------
  // Notifications
  // -------------------------------------------------------------------------
  const reloadNotifications = useCallback(async () => {
    if (!userId) {
      return;
    }
    const result = await loadNotifications(userId);
    if (!result.error) {
      setNotifications(result.data);
    }
  }, [userId]);

  const markNotificationRead = useCallback(
    async (id: string) => {
      setNotifications((prev) =>
        prev.map((notification) =>
          notification.id === id
            ? { ...notification, is_read: true }
            : notification,
        ),
      );
      const result = await apiMarkNotificationRead(id);
      if (!result.ok) {
        showToast("error", "Could not mark that notification as read.");
        await reloadNotifications();
      }
    },
    [reloadNotifications, showToast],
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!userId) {
      return;
    }
    setNotifications((prev) =>
      prev.map((notification) => ({ ...notification, is_read: true })),
    );
    const result = await apiMarkAllNotificationsRead(userId);
    if (!result.ok) {
      showToast("error", "Could not update your notifications.");
      await reloadNotifications();
    }
  }, [userId, reloadNotifications, showToast]);

  // -------------------------------------------------------------------------
  // Offers
  // -------------------------------------------------------------------------
  const dismissOffer = useCallback(
    (orderId: string) => {
      dismissedIdsRef.current.add(orderId);
      applyOffers((prev) => prev.filter((order) => order.id !== orderId));
    },
    [applyOffers],
  );

  const completeOffer = useCallback(
    (orderId: string) => {
      applyOffers((prev) => prev.filter((order) => order.id !== orderId));
    },
    [applyOffers],
  );

  const refreshStable = useCallback(
    (silent?: boolean) => refreshRef.current(silent ?? false),
    [],
  );
  const refreshSummaryStable = useCallback(
    (silent?: boolean) => refreshSummaryRef.current(silent ?? false),
    [],
  );

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.is_read).length,
    [notifications],
  );

  const value = useMemo<RiderContextValue>(
    () => ({
      access,
      profile,
      profileError,
      zoneName,
      reloadProfile,
      pool,
      rawPoolCount,
      openTrips,
      mine,
      payouts,
      activeTrip,
      earnings,
      stats,
      loading: dataLoading,
      refreshing,
      error,
      lastSyncedAt,
      summaryReady,
      deliveryVersion,
      refresh: refreshStable,
      refreshSummary: refreshSummaryStable,
      prefs,
      updatePrefs,
      location,
      refreshLocation,
      enableBackgroundLocation,
      dutyBusy,
      setDuty,
      freshIds,
      offers,
      offerOrder: offers[0] ?? null,
      dismissOffer,
      completeOffer,
      notifications,
      unreadCount,
      reloadNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      toast,
      showToast,
      signOut,
    }),
    [
      access,
      profile,
      profileError,
      zoneName,
      reloadProfile,
      pool,
      rawPoolCount,
      openTrips,
      mine,
      payouts,
      activeTrip,
      earnings,
      stats,
      dataLoading,
      refreshing,
      error,
      lastSyncedAt,
      summaryReady,
      deliveryVersion,
      refreshStable,
      refreshSummaryStable,
      prefs,
      updatePrefs,
      location,
      refreshLocation,
      enableBackgroundLocation,
      dutyBusy,
      setDuty,
      freshIds,
      offers,
      dismissOffer,
      completeOffer,
      notifications,
      unreadCount,
      reloadNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      toast,
      showToast,
      signOut,
    ],
  );

  return (
    <RiderContext.Provider value={value}>{children}</RiderContext.Provider>
  );
}

export function useRider(): RiderContextValue {
  const context = useContext(RiderContext);
  if (!context) {
    throw new Error("useRider must be used inside RiderProvider");
  }
  return context;
}
