import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Image,
  PanResponder,
  Pressable,
  View,
  type LayoutChangeEvent,
} from "react-native";

import { ZingoFlex, ZingoText, useZingoTheme } from "@zingo/design-system/react-native";

import { Icon } from "@/components/ui";
import type { Coords } from "@/rider/types";

const TILE_SIZE = 256;
const MIN_ZOOM = 11;
const MAX_ZOOM = 17;
const DEFAULT_ZOOM = 14;
const MAX_TILES = 36;
const MAX_LATITUDE = 85.05112878;

/**
 * OSM raster tiles by default. No API key and no native map module, so the
 * embedded map works in the existing Expo/Android build pipeline.
 *
 * Set EXPO_PUBLIC_MAP_TILE_URL to a policy-approved or self-hosted tile server
 * (must contain {z}, {x} and {y}) when traffic outgrows the public OSM service.
 */
const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_HEADERS = {
  // The OSM tile usage policy requires an identifying user agent.
  // React Native Android only sends this when the Image source is an array
  // (see the `source` prop on the tile Image below); an object source drops it.
  "User-Agent": "ZingoRider/0.4.0 (ZingoDelivery Chittagong)",
};

function resolveTileUrl(): string {
  const configured = process.env.EXPO_PUBLIC_MAP_TILE_URL?.trim();
  if (
    configured &&
    /^https?:\/\//i.test(configured) &&
    configured.includes("{z}") &&
    configured.includes("{x}") &&
    configured.includes("{y}")
  ) {
    return configured;
  }
  return DEFAULT_TILE_URL;
}

const TILE_URL = resolveTileUrl();

export type MapMarkerKind = "rider" | "pickup" | "dropoff" | "stop";

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  kind: MapMarkerKind;
  label?: string;
  highlighted?: boolean;
};

type WorldPoint = { x: number; y: number };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function project(lat: number, lng: number, zoom: number): WorldPoint {
  const scale = TILE_SIZE * 2 ** zoom;
  const safeLat = clamp(lat, -MAX_LATITUDE, MAX_LATITUDE);
  const sinLat = Math.sin((safeLat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y:
      (0.5 -
        Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) *
      scale,
  };
}

function unproject(point: WorldPoint, zoom: number): Coords {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (point.x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * point.y) / scale;
  const lat =
    (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    lat: clamp(lat, -MAX_LATITUDE, MAX_LATITUDE),
    lng: clamp(lng, -180, 180),
  };
}

function metersPerPixel(lat: number, zoom: number): number {
  return (
    (156543.03392 * Math.cos((clamp(lat, -MAX_LATITUDE, MAX_LATITUDE) * Math.PI) / 180)) /
    2 ** zoom
  );
}

function markerPalette(kind: MapMarkerKind): {
  background: string;
  border: string;
  icon: "bicycle" | "storefront" | "location" | "flag";
} {
  switch (kind) {
    case "pickup":
      return { background: "#B45309", border: "#FDE68A", icon: "storefront" };
    case "dropoff":
      return { background: "#B91C1C", border: "#FECACA", icon: "location" };
    case "stop":
      return { background: "#1D4ED8", border: "#BFDBFE", icon: "flag" };
    default:
      return { background: "#047857", border: "#A7F3D0", icon: "bicycle" };
  }
}

const TileImage = memo(function TileImage({
  uri,
  left,
  top,
  onError,
}: {
  uri: string;
  left: number;
  top: number;
  onError: () => void;
}) {
  // Keep the source array identity stable per URI so panning never re-fetches
  // unchanged tiles. Array source is required on Android to forward headers.
  const source = useMemo(() => [{ uri, headers: TILE_HEADERS }], [uri]);
  return (
    <Image
      source={source}
      onError={onError}
      fadeDuration={0}
      style={{
        position: "absolute",
        left,
        top,
        width: TILE_SIZE,
        height: TILE_SIZE,
      }}
    />
  );
});

/**
 * Embedded, pannable OpenStreetMap surface built from raster tiles with plain
 * React Native primitives. Pins, the search-radius ring and the rider position
 * are drawn as native views, so the map stays useful even when tiles cannot be
 * downloaded (offline / restricted network).
 */
export function TileMap({
  center,
  markers = [],
  radiusKm,
  height = 220,
  fill = false,
  panAllDirections = false,
  controlsTop = 8,
  showAttribution = true,
  initialZoom = DEFAULT_ZOOM,
  emptyTitle = "Location not available",
  emptyBody = "Turn on GPS to see your position and nearby deliveries on the map.",
  emptyAction,
  accessibilityLabel = "Map of your position and nearby deliveries",
}: {
  center: Coords | null;
  markers?: MapMarker[];
  radiusKm?: number;
  height?: number;
  /** Fill the parent container instead of using a fixed height. */
  fill?: boolean;
  /** Allow vertical panning too (use on a full-screen map without scroll). */
  panAllDirections?: boolean;
  controlsTop?: number;
  /** Hide the built-in attribution when the host renders it elsewhere. */
  showAttribution?: boolean;
  initialZoom?: number;
  emptyTitle?: string;
  emptyBody?: string;
  emptyAction?: ReactNode;
  accessibilityLabel?: string;
}) {
  const { colors, spacing } = useZingoTheme();
  const [size, setSize] = useState({ width: 0, height: fill ? 0 : height });
  const [zoom, setZoom] = useState(initialZoom);
  const [view, setView] = useState<Coords | null>(center);
  const [tileErrors, setTileErrors] = useState(0);
  const [userMoved, setUserMoved] = useState(false);

  const viewRef = useRef<Coords | null>(center);
  const gestureStartRef = useRef<Coords | null>(null);
  const pendingViewRef = useRef<Coords | null>(null);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    if (!center) {
      return;
    }
    if (!viewRef.current || !userMoved) {
      viewRef.current = center;
      setView(center);
    }
  }, [center, userMoved]);

  useEffect(() => {
    setTileErrors(0);
  }, [view?.lat, view?.lng, zoom]);

  useEffect(
    () => () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      pendingViewRef.current = null;
    },
    [],
  );

  const commitPendingView = useCallback(() => {
    frameRef.current = null;
    const pending = pendingViewRef.current;
    pendingViewRef.current = null;
    if (pending) {
      setView(pending);
      setUserMoved(true);
    }
  }, []);

  const finishGesture = useCallback(() => {
    gestureStartRef.current = null;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    const pending = pendingViewRef.current;
    pendingViewRef.current = null;
    if (pending) {
      setView(pending);
      setUserMoved(true);
    }
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_event, gesture) =>
          panAllDirections
            ? Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6
            : Math.abs(gesture.dx) > 8 &&
              Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderGrant: () => {
          gestureStartRef.current = viewRef.current;
        },
        onPanResponderMove: (_event, gesture) => {
          const start = gestureStartRef.current;
          if (!start) {
            return;
          }
          const startPoint = project(start.lat, start.lng, zoom);
          const next = unproject(
            { x: startPoint.x - gesture.dx, y: startPoint.y - gesture.dy },
            zoom,
          );
          // Native pan events can fire several times per frame. Keep only the
          // latest target and commit at most one state update per animation frame.
          viewRef.current = next;
          pendingViewRef.current = next;
          if (frameRef.current === null) {
            frameRef.current = requestAnimationFrame(commitPendingView);
          }
        },
        onPanResponderRelease: finishGesture,
        onPanResponderTerminate: finishGesture,
      }),
    [panAllDirections, zoom, commitPendingView, finishGesture],
  );

  function onLayout(event: LayoutChangeEvent) {
    const { width, height: measured } = event.nativeEvent.layout;
    if (width > 0 && measured > 0) {
      setSize({ width, height: measured });
    }
  }

  function recenter() {
    if (center) {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      pendingViewRef.current = null;
      viewRef.current = center;
      setView(center);
      setUserMoved(false);
    }
  }

  const onTileError = useCallback(() => {
    setTileErrors((count) => count + 1);
  }, []);

  function changeZoom(delta: number) {
    setZoom((current) => clamp(current + delta, MIN_ZOOM, MAX_ZOOM));
  }

  const activeCenter = view ?? center;

  const projection = useMemo(() => {
    if (!activeCenter || size.width <= 0) {
      return null;
    }
    const centerPoint = project(activeCenter.lat, activeCenter.lng, zoom);
    return {
      centerPoint,
      topLeft: {
        x: centerPoint.x - size.width / 2,
        y: centerPoint.y - size.height / 2,
      },
    };
  }, [activeCenter, size.width, size.height, zoom]);

  const tiles = useMemo(() => {
    if (!projection) {
      return [];
    }
    const startX = Math.floor(projection.topLeft.x / TILE_SIZE);
    const endX = Math.floor(
      (projection.topLeft.x + size.width) / TILE_SIZE,
    );
    const startY = Math.floor(projection.topLeft.y / TILE_SIZE);
    const endY = Math.floor(
      (projection.topLeft.y + size.height) / TILE_SIZE,
    );
    const maxTile = 2 ** zoom;
    const result: Array<{
      key: string;
      uri: string;
      left: number;
      top: number;
    }> = [];
    for (let x = startX; x <= endX && result.length < MAX_TILES; x += 1) {
      for (let y = startY; y <= endY && result.length < MAX_TILES; y += 1) {
        if (y < 0 || y >= maxTile) {
          continue;
        }
        const wrappedX = ((x % maxTile) + maxTile) % maxTile;
        const uri = TILE_URL.replace("{z}", String(zoom))
          .replace("{x}", String(wrappedX))
          .replace("{y}", String(y));
        result.push({
          key: `${zoom}/${wrappedX}/${y}`,
          uri,
          left: x * TILE_SIZE - projection.topLeft.x,
          top: y * TILE_SIZE - projection.topLeft.y,
        });
      }
    }
    return result;
  }, [projection, size.width, size.height, zoom]);

  const placedMarkers = useMemo(() => {
    if (!projection) {
      return [];
    }
    return markers
      .filter(
        (marker) =>
          Number.isFinite(marker.lat) &&
          Number.isFinite(marker.lng) &&
          marker.lat >= -90 &&
          marker.lat <= 90 &&
          marker.lng >= -180 &&
          marker.lng <= 180,
      )
      .map((marker) => {
        const point = project(marker.lat, marker.lng, zoom);
        return {
          ...marker,
          left: point.x - projection.topLeft.x,
          top: point.y - projection.topLeft.y,
        };
      });
  }, [markers, projection, zoom]);

  const radiusCircle = useMemo(() => {
    if (!projection || !activeCenter || !radiusKm || radiusKm <= 0) {
      return null;
    }
    const diameter =
      (radiusKm * 1000 * 2) / metersPerPixel(activeCenter.lat, zoom);
    if (!Number.isFinite(diameter) || diameter <= 0) {
      return null;
    }
    const capped = Math.min(diameter, 4000);
    return {
      size: capped,
      left: projection.centerPoint.x - projection.topLeft.x - capped / 2,
      top: projection.centerPoint.y - projection.topLeft.y - capped / 2,
    };
  }, [activeCenter, projection, radiusKm, zoom]);

  if (!activeCenter) {
    return (
      <ZingoFlex
        direction="column"
        spacing={8}
        alignItems="center"
        justifyContent="center"
        style={{
          minHeight: fill ? 240 : height,
          flex: fill ? 1 : undefined,
          borderRadius: fill ? 0 : 18,
          borderWidth: fill ? 0 : 1,
          borderColor: colors.line,
          backgroundColor: colors.surface2,
          padding: spacing.lg,
        }}
      >
        <Icon name="map-outline" size={26} color={colors.brand700} />
        <ZingoText variant="cardTitle" style={{ textAlign: "center" }}>
          {emptyTitle}
        </ZingoText>
        <ZingoText
          variant="caption"
          tone="muted"
          style={{ textAlign: "center" }}
        >
          {emptyBody}
        </ZingoText>
        {emptyAction ? (
          <View style={{ alignSelf: "stretch", marginTop: 4 }}>
            {emptyAction}
          </View>
        ) : null}
      </ZingoFlex>
    );
  }

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      onLayout={onLayout}
      style={{
        height: fill ? undefined : height,
        flex: fill ? 1 : undefined,
        alignSelf: "stretch",
        borderRadius: fill ? 0 : 18,
        borderWidth: fill ? 0 : 1,
        borderColor: colors.line,
        overflow: "hidden",
        backgroundColor: "#E8EDF2",
      }}
      {...panResponder.panHandlers}
    >
      {tiles.map((tile) => (
        <TileImage
          key={tile.key}
          uri={tile.uri}
          left={tile.left}
          top={tile.top}
          onError={onTileError}
        />
      ))}

      {radiusCircle ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: radiusCircle.left,
            top: radiusCircle.top,
            width: radiusCircle.size,
            height: radiusCircle.size,
            borderRadius: radiusCircle.size / 2,
            borderWidth: 1.5,
            borderColor: "rgba(4,120,87,0.55)",
            backgroundColor: "rgba(4,120,87,0.08)",
          }}
        />
      ) : null}

      <View pointerEvents="none" style={{ ...absoluteFill }}>
        {placedMarkers.map((marker) => {
          const palette = markerPalette(marker.kind);
          const isRider = marker.kind === "rider";
          const dotSize = isRider ? 18 : 22;
          return (
            <View
              key={marker.id}
              style={{
                position: "absolute",
                left: marker.left - dotSize / 2,
                top: marker.top - dotSize / 2,
                alignItems: "center",
              }}
            >
              <View
                style={{
                  width: dotSize,
                  height: dotSize,
                  borderRadius: dotSize / 2,
                  backgroundColor: palette.background,
                  borderWidth: 2.5,
                  borderColor: marker.highlighted ? colors.brandAccent : palette.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon
                  name={palette.icon}
                  size={isRider ? 10 : 12}
                  color="#FFFFFF"
                />
              </View>
              {marker.label ? (
                <View
                  style={{
                    marginTop: 2,
                    maxWidth: 110,
                    borderRadius: 6,
                    paddingHorizontal: 5,
                    paddingVertical: 2,
                    backgroundColor: "rgba(11,59,36,0.88)",
                  }}
                >
                  <ZingoText
                    variant="caption"
                    numberOfLines={1}
                    style={{ color: "#FFFFFF", fontSize: 9 }}
                  >
                    {marker.label}
                  </ZingoText>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {tileErrors > 4 ? (
        <View
          style={{
            position: "absolute",
            left: 8,
            right: 8,
            top: 8,
            borderRadius: 10,
            backgroundColor: "rgba(11,59,36,0.88)",
            paddingHorizontal: 8,
            paddingVertical: 5,
          }}
        >
          <ZingoText variant="caption" style={{ color: "#FFFFFF", fontSize: 10 }}>
            Map tiles are offline. Pins and your search area still show.
          </ZingoText>
        </View>
      ) : null}

      <ZingoFlex
        direction="column"
        spacing={6}
        style={{
          position: "absolute",
          right: 8,
          top: controlsTop,
        }}
      >
        <MapControl
          label="Zoom in"
          icon="add"
          onPress={() => changeZoom(1)}
        />
        <MapControl
          label="Zoom out"
          icon="remove"
          onPress={() => changeZoom(-1)}
        />
        <MapControl
          label="Recenter map on my location"
          icon="locate"
          disabled={!center}
          onPress={recenter}
        />
      </ZingoFlex>

      {showAttribution ? (
        <View
          style={{
            position: "absolute",
            left: 8,
            bottom: 6,
            borderRadius: 6,
            paddingHorizontal: 6,
            paddingVertical: 2,
            backgroundColor: "rgba(255,255,255,0.82)",
          }}
        >
          <ZingoText variant="caption" style={{ fontSize: 9, color: "#374151" }}>
            © OpenStreetMap contributors
          </ZingoText>
        </View>
      ) : null}
    </View>
  );
}

const absoluteFill = {
  position: "absolute" as const,
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
};

function MapControl({
  label,
  icon,
  onPress,
  disabled = false,
}: {
  label: string;
  icon: "add" | "remove" | "locate";
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 13,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? "#E5E7EB" : "rgba(255,255,255,0.95)",
        borderWidth: 1,
        borderColor: "rgba(17,24,39,0.12)",
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <Icon name={icon} size={18} color="#0B3B24" />
    </Pressable>
  );
}
