import { Moon, Sun, Sunrise, type LucideIcon } from "lucide-react";
import type { TFunction } from "i18next";
import type { MinyanRow } from "@/hooks/use-minyanim";
import { distanceMeters } from "@/lib/geo";

export function prayerIcon(prayer: string): LucideIcon {
  return prayer === "shacharit" ? Sunrise : prayer === "mincha" ? Sun : Moon;
}

/** "350 m" / "1.2 km", localized units. */
export function formatDistance(meters: number, locale: string): string {
  try {
    if (meters < 1000) {
      return new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "meter",
        unitDisplay: "short",
        maximumFractionDigits: 0,
      }).format(Math.max(10, Math.round(meters / 10) * 10));
    }
    return new Intl.NumberFormat(locale, {
      style: "unit",
      unit: "kilometer",
      unitDisplay: "short",
      maximumFractionDigits: 1,
    }).format(meters / 1000);
  } catch {
    return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
  }
}

/** "in 8 min" / "5 min ago" / "live now" for a nearby minyan. */
export function formatStart(m: MinyanRow, nowMs: number, t: TFunction, locale: string): string {
  if (!m.scheduled_at) return t("home.liveNow");
  const diffMin = Math.round((new Date(m.scheduled_at).getTime() - nowMs) / 60000);
  if (diffMin === 0) return t("home.liveNow");
  try {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "always", style: "short" });
    if (Math.abs(diffMin) < 60) return rtf.format(diffMin, "minute");
    return rtf.format(Math.round(diffMin / 60), "hour");
  } catch {
    return diffMin > 0 ? `+${diffMin} min` : `${diffMin} min`;
  }
}

export function distanceTo(
  m: MinyanRow,
  position: { lat: number; lng: number } | null,
): number | null {
  if (!position) return null;
  return distanceMeters(position, { lat: m.latitude, lng: m.longitude });
}

export function formatHistoryDate(iso: string, locale: string): string {
  const d = new Date(iso);
  try {
    const day = new Intl.DateTimeFormat(locale, {
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(d);
    const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(d);
    return `${day} · ${time}`;
  } catch {
    return d.toLocaleString();
  }
}
