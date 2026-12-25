import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { getAppPref, setAppPref } from "@/lib/app-prefs";
import {
  angularDistance,
  compassNeedsPermission,
  requestCompassPermission,
  watchHeading,
  type CompassPermission,
} from "@/lib/compass";

const PERMISSION_PREF = "compass:permission";
/** Ignore jitter below this many degrees to keep re-renders low. */
const MIN_STEP_DEG = 1;

/**
 * Live device heading (degrees from north, or null when unknown).
 *
 * Listens to orientation events from mount. Where the browser gates them
 * behind DeviceOrientationEvent.requestPermission() (iOS 13+), the request
 * must come from a user gesture: the first tap anywhere inside
 * `gestureTarget` asks once (passive, capture phase — never blocks the tap),
 * and `request()` lets a button ask explicitly. The answer is remembered in
 * app prefs so a refusal isn't re-asked on every launch.
 */
export function useLiveHeading(gestureTarget: RefObject<HTMLElement | null>) {
  const [heading, setHeading] = useState<number | null>(null);
  const [permission, setPermission] = useState<CompassPermission>("pending");
  const headingRef = useRef<number | null>(null);

  useEffect(() => {
    const stop = watchHeading((h) => {
      const prev = headingRef.current;
      if (prev != null && angularDistance(prev, h) < MIN_STEP_DEG) return;
      headingRef.current = h;
      setHeading(h);
    });
    return stop;
  }, []);

  const request = useCallback(async (): Promise<CompassPermission> => {
    // Runs synchronously up to the native prompt, so it stays inside the gesture.
    const p = await requestCompassPermission();
    setPermission(p);
    if (p === "granted" || p === "denied") void setAppPref(PERMISSION_PREF, p);
    return p;
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
      setPermission("unavailable");
      return;
    }
    if (!compassNeedsPermission()) {
      setPermission("granted");
      return;
    }
    let cancelled = false;
    let detach = () => {};
    void getAppPref(PERMISSION_PREF).then((saved) => {
      if (cancelled) return;
      if (saved === "denied") {
        setPermission("denied");
        return;
      }
      const el = gestureTarget.current;
      if (!el) return;
      const onGesture = () => {
        detach();
        if (headingRef.current != null) {
          setPermission("granted");
          return;
        }
        void request();
      };
      // pointerup/touchend count as user activation for touch; pointerdown does not.
      const opts: AddEventListenerOptions = { capture: true, passive: true };
      el.addEventListener("pointerup", onGesture, opts);
      el.addEventListener("touchend", onGesture, opts);
      detach = () => {
        el.removeEventListener("pointerup", onGesture, opts);
        el.removeEventListener("touchend", onGesture, opts);
      };
    });
    return () => {
      cancelled = true;
      detach();
    };
  }, [gestureTarget, request]);

  return { heading, permission, request };
}
