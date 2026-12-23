"use client";

import { useCallback, useEffect, useState } from "react";
import { api, isOfflineError, SHIFT_REQUIRED_EVENT } from "./api";
import { loadWithOfflineFallback } from "./offline-cache";
import type { MyShiftState, ShiftItem } from "./types";

/**
 * The signed-in employee's shift (custom profile "shiftTracking", SERVER services/shift-service.ts),
 * reloaded every minute, when the app comes back to the foreground, and whenever SERVER refuses a
 * request with SHIFT_REQUIRED (api.ts). `gated` = show the Start Shift screen instead of the app.
 * Offline the last known state is used but never gates: a phone can't start a shift offline, and
 * the till must keep selling (SERVER checks again once requests go through).
 */
export function useShift(enabled: boolean): {
  state: MyShiftState | null;
  loaded: boolean;
  gated: boolean;
  onShift: ShiftItem | null;
  reload: () => void;
  setState: (state: MyShiftState) => void;
} {
  const [state, setState] = useState<MyShiftState | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(() => {
    if (!enabled) return;
    loadWithOfflineFallback("shift", () => api.getMyShift(), isOfflineError)
      .then((r) => {
        setState(r.data);
        setFromCache(r.fromCache);
      })
      .catch(() => {
        // No state yet (offline with nothing cached): the app stays usable.
      })
      .finally(() => setLoaded(true));
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    const timer = setInterval(reload, 60_000);
    window.addEventListener(SHIFT_REQUIRED_EVENT, reload);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener(SHIFT_REQUIRED_EVENT, reload);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, reload]);

  const current = state?.current ?? null;
  const onShift = current && !current.endedAt ? current : null;
  return {
    state,
    loaded: !enabled || loaded,
    gated: enabled && !!state?.required && !onShift && !fromCache,
    onShift: state?.required ? onShift : null,
    reload,
    setState: (next) => {
      setState(next);
      setFromCache(false);
    },
  };
}
