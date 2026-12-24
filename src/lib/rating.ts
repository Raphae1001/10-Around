/**
 * App Store rating prompt (SKStoreReviewController via
 * @capacitor-community/in-app-review).
 *
 * Asked at most once per app version, on native iOS only, and only after a
 * minyan actually happened (the user answered "yes, we made it"). iOS itself
 * also rate-limits the sheet (max 3 times / 365 days), so this may show
 * nothing — that is expected.
 */
import { Capacitor } from "@capacitor/core";
import { getAppPref, setAppPref } from "@/lib/app-prefs";

const PREF_KEY = "rating.lastPromptedVersion";

export async function requestReviewOnce(): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") return;
  try {
    const { App } = await import("@capacitor/app");
    const { version } = await App.getInfo();
    const current = version || "unknown";
    const last = await getAppPref(PREF_KEY);
    if (last === current) return;
    await setAppPref(PREF_KEY, current);
    const { InAppReview } = await import("@capacitor-community/in-app-review");
    // Give the success toast / dialog close animation a moment first.
    await new Promise((r) => setTimeout(r, 1200));
    await InAppReview.requestReview();
  } catch {
    /* never block the flow on a rating prompt */
  }
}
