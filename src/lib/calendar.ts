/**
 * "Add to calendar" for scheduled minyanim.
 *
 * Builds a standard .ics (one VEVENT, 20 min, alarm 10 min before) and hands
 * it to the system so iOS / macOS / Android show their own "Add event" sheet.
 * No calendar permission is ever requested.
 *
 * - Web (desktop + mobile Safari/Chrome): the .ics is opened from a Blob.
 *   iOS Safari previews text/calendar and offers "Add to Calendar"; desktop
 *   browsers download the file, which opens in the default calendar app.
 * - Native app (Capacitor): WKWebView ignores Blob downloads and none of the
 *   installed plugins can write a file, so the .ics travels in the URL
 *   *fragment* of the public minyan page, opened in the in-app Safari sheet
 *   (@capacitor/browser). That page (routes/minyan_.$id.tsx) decodes it and
 *   opens it the same way as on the web. A fragment is never sent to the
 *   server, so the event details stay on the device.
 */
import { Capacitor } from "@capacitor/core";
import { appOrigin } from "@/lib/share";

export const CALENDAR_EVENT_MINUTES = 20;
export const CALENDAR_ALARM_MINUTES = 10;
/** Fragment prefix used to carry an .ics to the public minyan page. */
export const ICS_HASH_PREFIX = "#ics=";

export type CalendarEvent = {
  uid: string;
  title: string;
  start: Date;
  durationMinutes?: number;
  alarmMinutesBefore?: number;
  location?: string | null;
  url?: string | null;
  description?: string | null;
};

function icsDate(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** RFC 5545 text escaping. */
function esc(v: string): string {
  return v
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** RFC 5545 line folding (75 octets; approximated with UTF-16 code units, safe in practice). */
function fold(line: string): string {
  if (line.length <= 73) return line;
  const parts: string[] = [];
  let rest = line;
  parts.push(rest.slice(0, 73));
  rest = rest.slice(73);
  while (rest.length > 0) {
    parts.push(" " + rest.slice(0, 72));
    rest = rest.slice(72);
  }
  return parts.join("\r\n");
}

export function buildIcs(ev: CalendarEvent): string {
  const dur = ev.durationMinutes ?? CALENDAR_EVENT_MINUTES;
  const alarm = ev.alarmMinutesBefore ?? CALENDAR_ALARM_MINUTES;
  const end = new Date(ev.start.getTime() + dur * 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//10 Around//Minyan//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${esc(ev.uid)}@10around`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(ev.start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${esc(ev.title)}`,
    ev.location ? `LOCATION:${esc(ev.location)}` : "",
    ev.description ? `DESCRIPTION:${esc(ev.description)}` : "",
    ev.url ? `URL:${ev.url}` : "",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(ev.title)}`,
    `TRIGGER:-PT${alarm}M`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.map(fold).join("\r\n") + "\r\n";
}

function isIOSWeb(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (/macintosh/i.test(ua) && typeof document !== "undefined" && "ontouchend" in document)
  );
}

/** Opens .ics text with the browser (web only). */
export function openIcsInBrowser(ics: string, fileName = "minyan.ics"): void {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  // iOS Safari previews text/calendar ("Add to Calendar") only when the file
  // is navigated to; with `download` it goes to Files instead.
  if (!isIOSWeb()) a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Reads an .ics passed in a `#ics=` fragment (public minyan page). */
export function icsFromHash(hash: string): string | null {
  if (!hash.startsWith(ICS_HASH_PREFIX)) return null;
  try {
    const ics = fromBase64Url(hash.slice(ICS_HASH_PREFIX.length));
    return ics.startsWith("BEGIN:VCALENDAR") ? ics : null;
  } catch {
    return null;
  }
}

/** Public web origin usable from the native app (the app itself runs on capacitor://localhost). */
function publicWebOrigin(): string | null {
  const origin = appOrigin();
  return /^https?:\/\//.test(origin) && !/localhost|127\.0\.0\.1/.test(origin) ? origin : null;
}

/**
 * Hands a minyan event to the system calendar. Returns false if no route
 * was available (caller shows an error toast).
 */
export async function addMinyanToCalendar(ev: CalendarEvent, minyanId: string): Promise<boolean> {
  const ics = buildIcs(ev);
  if (!Capacitor.isNativePlatform()) {
    openIcsInBrowser(ics);
    return true;
  }
  const origin = publicWebOrigin();
  if (!origin) return false;
  try {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({
      url: `${origin}/minyan/${encodeURIComponent(minyanId)}${ICS_HASH_PREFIX}${toBase64Url(ics)}`,
      presentationStyle: "popover",
    });
    return true;
  } catch {
    return false;
  }
}
