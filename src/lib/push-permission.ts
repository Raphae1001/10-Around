/**
 * Notification permission helpers for in-app opt-ins ("Notify me", the
 * nearby-alerts toggle). The OS prompt is only ever opened right after the
 * user confirmed the in-app primer (see use-notify-permission.tsx).
 */
import { isNative } from "@/lib/native";
import { syncPushRegistration } from "@/lib/push-sync";

export type PushPermissionState = "granted" | "denied" | "prompt";

export async function getPushPermission(): Promise<PushPermissionState> {
  if (isNative()) {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const { receive } = await PushNotifications.checkPermissions();
    if (receive === "granted") return "granted";
    if (receive === "denied") return "denied";
    return "prompt";
  }
  // Web preview: no Notification API → nothing to ask, don't block the opt-in.
  if (typeof window === "undefined" || !("Notification" in window)) return "granted";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "prompt";
}

/** Opens the OS prompt; when granted, registers the device token for this user. */
export async function requestPushPermission(userId: string | undefined): Promise<boolean> {
  if (isNative()) {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const { receive } = await PushNotifications.requestPermissions();
    if (receive !== "granted") return false;
    if (userId) await syncPushRegistration(userId);
    return true;
  }
  if (typeof window === "undefined" || !("Notification" in window)) return true;
  if (Notification.permission === "default") await Notification.requestPermission();
  return Notification.permission === "granted";
}
