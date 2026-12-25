/**
 * Direction for prayer: great-circle bearing toward the Temple Mount in
 * Jerusalem, plus the device compass heading from DeviceOrientationEvent.
 */
import { distanceMeters } from "@/lib/geo";

export const TEMPLE_MOUNT = { lat: 31.7781, lng: 35.236 } as const;

/** Below this distance the user is "in Jerusalem": face the Temple Mount itself. */
export const IN_JERUSALEM_METERS = 2000;

type LatLng = { lat: number; lng: number };

const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

/** Normalises any angle to [0, 360). */
export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Initial great-circle bearing from `from` to `to`, in degrees clockwise from true north. */
export function initialBearing(from: LatLng, to: LatLng): number {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeDeg(toDeg(Math.atan2(y, x)));
}

export function bearingToJerusalem(from: LatLng): number {
  return initialBearing(from, TEMPLE_MOUNT);
}

export function distanceToJerusalemKm(from: LatLng): number {
  return distanceMeters(from, TEMPLE_MOUNT) / 1000;
}

export const CARDINALS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Cardinal = (typeof CARDINALS)[number];

/** 8-point compass direction for a bearing. */
export function cardinalFor(bearing: number): Cardinal {
  return CARDINALS[Math.round(normalizeDeg(bearing) / 45) % 8];
}

/**
 * Shortest signed rotation from `current` to `target` added to `current`,
 * so a CSS transition never spins the long way round across 0°/360°.
 */
export function unwrapAngle(current: number, target: number): number {
  const delta = ((normalizeDeg(target) - normalizeDeg(current) + 540) % 360) - 180;
  return current + delta;
}

/* ------------------------------------------------------------------ */
/* Device heading                                                      */
/* ------------------------------------------------------------------ */

export type CompassPermission = "pending" | "granted" | "denied" | "unavailable";

type IOSOrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type OrientationCtor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

/**
 * Asks for motion/orientation access. On iOS 13+ this must be called from a
 * user gesture (the tap that opens the compass); elsewhere it resolves
 * immediately.
 */
export async function requestCompassPermission(): Promise<CompassPermission> {
  if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
    return "unavailable";
  }
  const Ctor = DeviceOrientationEvent as OrientationCtor;
  if (typeof Ctor.requestPermission === "function") {
    try {
      return (await Ctor.requestPermission()) === "granted" ? "granted" : "denied";
    } catch {
      return "denied";
    }
  }
  return "granted";
}

/** Current screen rotation, so the heading follows the top edge of the screen. */
function screenAngle(): number {
  if (typeof window === "undefined") return 0;
  const a = window.screen?.orientation?.angle;
  if (typeof a === "number") return a;
  const legacy = (window as Window & { orientation?: number }).orientation;
  return typeof legacy === "number" ? legacy : 0;
}

/** Heading in degrees clockwise from north, or null when the event carries no absolute heading. */
export function headingFromEvent(e: DeviceOrientationEvent): number | null {
  const ios = (e as IOSOrientationEvent).webkitCompassHeading;
  if (typeof ios === "number" && !Number.isNaN(ios)) return normalizeDeg(ios + screenAngle());
  if (e.absolute && typeof e.alpha === "number") return normalizeDeg(360 - e.alpha + screenAngle());
  return null;
}

/**
 * Subscribes to the device heading. Calls `onHeading` with each new value
 * (degrees from north). Returns an unsubscribe function.
 */
export function watchHeading(onHeading: (heading: number) => void): () => void {
  if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
    return () => {};
  }
  const handler = (e: Event) => {
    const h = headingFromEvent(e as DeviceOrientationEvent);
    if (h != null) onHeading(h);
  };
  // Chromium exposes true-north readings on a dedicated event.
  const absoluteEvent = "ondeviceorientationabsolute" in window;
  const name = absoluteEvent ? "deviceorientationabsolute" : "deviceorientation";
  window.addEventListener(name, handler);
  return () => window.removeEventListener(name, handler);
}

/* ------------------------------------------------------------------ */
/* Live needle                                                         */
/* ------------------------------------------------------------------ */

/** Within this many degrees of the bearing, the user is facing Jerusalem. */
export const ALIGNED_DEG = 8;

/** Smallest absolute angle between two directions, in [0, 180]. */
export function angularDistance(a: number, b: number): number {
  return Math.abs(((normalizeDeg(a - b) + 540) % 360) - 180);
}

/**
 * Screen rotation of a needle pointing toward `bearing`. With a device
 * heading the needle is relative to the top of the phone (bearing − heading);
 * without one it is relative to north (north-up dial).
 */
export function needleRotation(bearing: number, heading: number | null): number {
  return heading == null ? normalizeDeg(bearing) : normalizeDeg(bearing - heading);
}

/** True when the phone's top edge points within `tolerance`° of the bearing. */
export function isAligned(
  bearing: number,
  heading: number | null,
  tolerance = ALIGNED_DEG,
): boolean {
  return heading != null && angularDistance(bearing, heading) <= tolerance;
}

/** True when this browser gates orientation events behind requestPermission (iOS 13+). */
export function compassNeedsPermission(): boolean {
  if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") return false;
  return typeof (DeviceOrientationEvent as OrientationCtor).requestPermission === "function";
}
