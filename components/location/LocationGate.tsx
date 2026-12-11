"use client";

import { Loader2, LocateFixed, MapPin, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import DeliveryMap from "@/components/maps/DeliveryMap";
import type { MapPoint } from "@/components/map/mapConfig";
import {
  isWithinCoverage,
  LOCATION_OPEN_EVENT,
  readSavedLocation,
  saveLocation,
} from "@/components/location/locationStore";

/** Same centre the map picker uses for Chittagong (mapConfig CHITTAGONG_CENTER). */
const MAP_CENTER: MapPoint = { lat: 22.3569, lng: 91.7832 };

export default function LocationGate() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"ask" | "map">("ask");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [point, setPoint] = useState<MapPoint | null>(null);
  const [pointLabel, setPointLabel] = useState("Pinned location");

  const close = useCallback(() => {
    setOpen(false);
    setGeoError(null);
  }, []);

  const requestGps = useCallback(() => {
    setGeoError(null);

    if (!window.isSecureContext) {
      setGeoError(
        "Location needs a secure (HTTPS) page. Pick your spot on the map instead.",
      );
      setOpen(true);
      return;
    }

    if (!navigator.geolocation) {
      setGeoError(
        "This browser cannot read your location. Pick your spot on the map instead.",
      );
      setOpen(true);
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const next = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };

        if (!isWithinCoverage(next)) {
          setGeoError(
            "You're outside Chittagong — we deliver only in Chittagong right now.",
          );
          setOpen(true);
          return;
        }

        saveLocation({
          lat: next.lat,
          lng: next.lng,
          accuracy:
            position.coords.accuracy > 0 ? position.coords.accuracy : null,
          label: "Current location",
          source: "gps",
        });
        setPoint(next);
        setOpen(false);
      },
      (error) => {
        setLocating(false);
        setGeoError(
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Pick your spot on the map instead."
            : "Couldn't read your location. Pick your spot on the map instead.",
        );
        setOpen(true);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }, []);

  // On startup: refresh silently when permission is already granted,
  // otherwise ask with the sheet. Reopenable any time from the navbar pill.
  useEffect(() => {
    const reopen = () => {
      setMode("ask");
      setGeoError(null);
      setOpen(true);
    };

    window.addEventListener(LOCATION_OPEN_EVENT, reopen);

    const saved = readSavedLocation();
    let cancelled = false;

    if (!navigator.permissions) {
      if (!saved) {
        setOpen(true);
      }
    } else {
      navigator.permissions
        .query({ name: "geolocation" })
        .then((status) => {
          if (cancelled) {
            return;
          }
          if (status.state === "granted") {
            requestGps();
          } else if (!saved) {
            setOpen(true);
          }
        })
        .catch(() => {
          if (!cancelled && !saved) {
            setOpen(true);
          }
        });
    }

    return () => {
      cancelled = true;
      window.removeEventListener(LOCATION_OPEN_EVENT, reopen);
    };
  }, [requestGps]);

  // Escape closes; page scroll locks behind the sheet.
  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  if (!open) {
    return null;
  }

  const pointOutside = point !== null && !isWithinCoverage(point);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close location prompt"
        onClick={close}
        className="absolute inset-0 cursor-default bg-black/50"
        tabIndex={-1}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-gate-title"
        className="animate-sheet-up relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-line bg-surface shadow-lift sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex items-start gap-2 px-4 pb-1 pt-4">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300">
            <MapPin size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id="location-gate-title"
              className="text-base font-black text-content"
            >
              Where should we deliver?
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Set your location once — we show nearby shops and your exact
              delivery fee at checkout.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close location prompt"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-content"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {mode === "ask" ? (
          <div className="space-y-2.5 px-4 pb-4 pt-2">
            <button
              type="button"
              onClick={requestGps}
              disabled={locating}
              autoFocus
              className="btn btn-primary min-h-12 w-full !rounded-2xl text-sm font-black"
            >
              {locating ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <LocateFixed size={16} aria-hidden="true" />
              )}
              {locating ? "Locating…" : "Use my GPS location"}
            </button>

            {geoError && (
              <p role="alert" className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {geoError}
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                setGeoError(null);
                setMode("map");
              }}
              className="btn btn-secondary min-h-12 w-full !rounded-2xl text-sm font-black"
            >
              <MapPin size={16} aria-hidden="true" />
              Pick on map
            </button>

            <button
              type="button"
              onClick={close}
              className="min-h-9 w-full text-xs font-bold text-muted transition hover:text-content"
            >
              Browse first — set location at checkout
            </button>
          </div>
        ) : (
          <div className="px-4 pb-4 pt-2">
            <DeliveryMap
              hub={MAP_CENTER}
              value={point}
              onChange={setPoint}
              onAddressSelect={(label) => setPointLabel(label)}
              onLocatingChange={setLocating}
            />
            {pointOutside && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                That spot is outside Chittagong — we deliver only in
                Chittagong right now.
              </p>
            )}
            {geoError && !locating && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {geoError}
              </p>
            )}
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMode("ask")}
                className="inline-flex min-h-11 shrink-0 items-center px-2 text-xs font-bold text-muted transition hover:text-content"
              >
                Back
              </button>
              <button
                type="button"
                disabled={!point || locating || pointOutside}
                onClick={() => {
                  if (!point) {
                    return;
                  }
                  saveLocation({
                    lat: point.lat,
                    lng: point.lng,
                    accuracy: null,
                    label: pointLabel,
                    source: "map",
                  });
                  setOpen(false);
                }}
                className="btn btn-primary min-h-11 flex-1 !rounded-2xl text-sm font-black"
              >
                <MapPin size={15} aria-hidden="true" />
                Use this location
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
