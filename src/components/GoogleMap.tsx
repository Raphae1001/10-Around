/// <reference types="google.maps" />
import { APIProvider, Map, useMap } from "@vis.gl/react-google-maps";
import type { Cluster } from "@googlemaps/markerclusterer";
import { useEffect, useRef, useState } from "react";
import { mapStyleForTheme } from "@/lib/map-styles";
import { tapLight } from "@/lib/haptics";
import { useHtmlOverlay } from "@/components/map/useHtmlOverlay";
import {
  bearingToJerusalem,
  distanceToJerusalemKm,
  needleRotation,
  normalizeDeg,
  unwrapAngle,
  watchHeading,
} from "@/lib/compass";

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY as string | undefined;

const TARGET_ZOOM = 15;
const ARRIVAL_START_ZOOM = 11;
const ARRIVAL_DURATION_MS = 1100;

export type MapPinDatum = {
  id: string;
  lat: number;
  lng: number;
  label?: string;
  tone?: "gold" | "urgent" | "success" | "sky";
  onClick?: () => void;
};

/** Blurred density zone — badge only (no geo radius rings). */
export type DensityHalo = {
  id: string;
  lat: number;
  lng: number;
  /** 0–1 normalised member density for this zone */
  intensity: number;
  /** Raw member count, shown in the floating count badge. */
  memberCount?: number;
};

/**
 * Map pin fills come from the live theme tokens (--accent for open minyanim,
 * --success for complete ones). The pin SVGs are detached data URIs that
 * Google's renderer draws outside the page's CSS cascade, so var(--accent)
 * would never resolve inside them: the token is read off <html> and
 * normalised to rgb() (tokens may be oklch / color-mix) before baking.
 * urgent/sky are legacy semantic tones kept for the old map screen.
 */
const toneToken: Record<NonNullable<MapPinDatum["tone"]>, [string, string]> = {
  gold: ["--accent", "#1f95bc"],
  success: ["--success", "#2fae7a"],
  urgent: ["--accent", "#1f95bc"],
  sky: ["--accent", "#1f95bc"],
};

/** Reads a CSS custom property's live value off <html> (theme-aware). */
function readCssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

let colorCanvas: CanvasRenderingContext2D | null | undefined;

/** Any CSS color (oklch, color-mix, hex…) → rgb() string safe inside an SVG data URI. */
function toRgb(color: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  if (colorCanvas === undefined) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    colorCanvas = c.getContext("2d", { willReadFrequently: true });
  }
  const ctx = colorCanvas;
  if (!ctx) return fallback;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = fallback;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return a === 0 ? fallback : `rgb(${r},${g},${b})`;
}

/** Resolved fill color of a token, ready for SVG. */
function tokenColor(name: string, fallback: string): string {
  return toRgb(readCssVar(name, fallback), fallback);
}

const PIN_FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text',Inter,system-ui,sans-serif";
const PIN_FONT_SIZE = 13;
const PIN_HEIGHT = 28;
const PIN_PAD_X = 10;
/** Room around the pill for the soft drop shadow. */
const PIN_SHADOW_PAD = 6;

let measureCtx: CanvasRenderingContext2D | null | undefined;

function measurePinText(text: string): number {
  if (typeof document !== "undefined") {
    if (measureCtx === undefined) measureCtx = document.createElement("canvas").getContext("2d");
    if (measureCtx) {
      measureCtx.font = `700 ${PIN_FONT_SIZE}px ${PIN_FONT}`;
      return Math.ceil(measureCtx.measureText(text).width);
    }
  }
  return Math.ceil(text.length * 7.6);
}

/**
 * "7/10" pill pin: token fill, white bold count, 2px white border, soft
 * shadow. Same recipe as the Minyanim tab mini-map pins.
 */
function pinIcon(tone: NonNullable<MapPinDatum["tone"]>, label = "") {
  const [token, fallback] = toneToken[tone];
  const fill = tokenColor(token, fallback);
  const pillW = Math.max(PIN_HEIGHT, measurePinText(label) + PIN_PAD_X * 2);
  const w = pillW + PIN_SHADOW_PAD * 2;
  const h = PIN_HEIGHT + PIN_SHADOW_PAD * 2;
  const fid = `pin-shadow-${tone}`;
  const esc = label.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <filter id="${fid}" x="-30%" y="-50%" width="160%" height="200%">
        <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000000" flood-opacity="0.22"/>
      </filter>
    </defs>
    <rect x="${PIN_SHADOW_PAD + 1}" y="${PIN_SHADOW_PAD + 1}" width="${pillW - 2}" height="${PIN_HEIGHT - 2}" rx="${(PIN_HEIGHT - 2) / 2}" fill="${fill}" stroke="#ffffff" stroke-width="2" filter="url(#${fid})"/>
    <text x="${w / 2}" y="${h / 2 + 0.5}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="${PIN_FONT.replace(/'/g, "")}" font-size="${PIN_FONT_SIZE}" font-weight="700">${esc}</text>
  </svg>`;
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, w, h };
}

function Recenter({
  center,
  nonce = 0,
}: {
  center: { lat: number; lng: number } | null;
  nonce?: number;
}) {
  const map = useMap();
  const firstRef = useRef(true);
  useEffect(() => {
    if (!map || !center) return;
    if (firstRef.current) {
      firstRef.current = false;
      if (nonce === 0) return;
    }
    map.panTo(center);
  }, [map, center, nonce]);
  return null;
}

/** Applique le style custom selon le thème de l'app (dark mode dédié). */
function ThemeStyler({ theme }: { theme: "light" | "dark" }) {
  const map = useMap();
  useEffect(() => {
    if (map) map.setOptions({ styles: mapStyleForTheme(theme) });
  }, [map, theme]);
  return null;
}

/**
 * Animation d'arrivée : zoom-in progressif (eased) centré sur l'utilisateur au
 * premier chargement, une seule fois. Utilise setCenter/setZoom (API universelle).
 */
function ArrivalZoom({ center }: { center: { lat: number; lng: number } }) {
  const map = useMap();
  const doneRef = useRef(false);
  useEffect(() => {
    if (!map || doneRef.current) return;
    doneRef.current = true;

    map.setCenter(center);
    map.setZoom(ARRIVAL_START_ZOOM);

    const start = performance.now();
    let raf = 0;
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ARRIVAL_DURATION_MS);
      const zoom = ARRIVAL_START_ZOOM + (TARGET_ZOOM - ARRIVAL_START_ZOOM) * easeOutCubic(t);
      map.setZoom(zoom);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  return null;
}

/** Cluster bubble — same language as the pins: accent fill, white border + bold white count. */
function makeClusterRenderer() {
  const accent = tokenColor("--accent", "#1f95bc");
  return {
    render(cluster: Cluster) {
      const { count, position } = cluster;
      const size = count < 10 ? 36 : count < 50 ? 42 : 48;
      const box = size + PIN_SHADOW_PAD * 2;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 ${box} ${box}">
      <defs>
        <filter id="s" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity="0.22"/>
        </filter>
      </defs>
      <circle cx="${box / 2}" cy="${box / 2}" r="${size / 2 - 1}" fill="${accent}" stroke="#ffffff" stroke-width="2" filter="url(#s)"/>
    </svg>`;
      return new google.maps.Marker({
        position,
        icon: {
          url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
          scaledSize: new google.maps.Size(box, box),
          anchor: new google.maps.Point(box / 2, box / 2),
          labelOrigin: new google.maps.Point(box / 2, box / 2),
        },
        label: {
          text: String(count),
          color: "#ffffff",
          fontSize: "13px",
          fontWeight: "700",
        },
        zIndex: 1000 + count,
      });
    },
  };
}

/**
 * Couche pins clusterisée — import dynamique du clusterer (évite crash SSR/CJS)
 * et ne s'exécute qu'une fois google.maps disponible via useMap().
 */
function ClusteredPins({ pins, theme }: { pins: MapPinDatum[]; theme: "light" | "dark" }) {
  const map = useMap();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clustererRef = useRef<any>(null);

  useEffect(() => {
    if (!map || typeof google === "undefined") return;

    let cancelled = false;

    void (async () => {
      const mod = await import("@googlemaps/markerclusterer");
      if (cancelled) return;

      const MarkerClusterer = mod.MarkerClusterer ?? mod.default?.MarkerClusterer;
      if (!MarkerClusterer) return;

      // Recreated on theme change too — the renderer/icons bake in the
      // resolved accent color at creation time (detached SVG data URIs
      // can't read CSS vars live), so a stale clusterer would keep the
      // old theme's color until the next pins update.
      clustererRef.current?.clearMarkers();
      clustererRef.current = new MarkerClusterer({ map, renderer: makeClusterRenderer() });
      const clusterer = clustererRef.current;

      const markers = pins.map((p) => {
        const tone = p.tone ?? "gold";
        const icon = pinIcon(tone, p.label);
        const marker = new google.maps.Marker({
          position: { lat: p.lat, lng: p.lng },
          icon: {
            url: icon.url,
            scaledSize: new google.maps.Size(icon.w, icon.h),
            anchor: new google.maps.Point(icon.w / 2, icon.h / 2),
          },
          // Count is drawn inside the SVG — no Google Label overlay.
        });
        if (p.onClick) {
          marker.addListener("click", () => {
            void tapLight();
            p.onClick?.();
          });
        }
        return marker;
      });

      clusterer.clearMarkers();
      clusterer.addMarkers(markers);
    })();

    return () => {
      cancelled = true;
      clustererRef.current?.clearMarkers();
    };
  }, [map, pins, theme]);

  useEffect(() => {
    return () => {
      clustererRef.current?.clearMarkers();
      clustererRef.current = null;
    };
  }, []);

  return null;
}

const USER_BUBBLE = 44;
const USER_RING = 4;
/** Below this distance the bearing is meaningless (standing on the Temple Mount). */
const TAIL_HIDE_KM = 0.03;
const PERSON_GLYPH =
  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true"><circle cx="12" cy="8" r="4.2"/><path d="M3.8 20.2c0-4.2 3.7-7 8.2-7s8.2 2.8 8.2 7c0 .5-.4.8-.9.8H4.7c-.5 0-.9-.3-.9-.8z"/></svg>';

/**
 * "You are here" bubble pin: a white ring with an accent-filled disc and the
 * user's initials (a person glyph for guests), plus a small white tail whose
 * tip points toward the Temple Mount in Jerusalem for prayer. The map is
 * north-up, so the on-map direction is the great-circle bearing itself
 * (minus the map heading, should it ever be rotated). Only the tail rotates;
 * the disc stays upright. var(--accent) resolves live here (real DOM, not a
 * data URI), so it follows theme changes without a re-render. The overlay
 * wrapper is centered on the coordinates, so the disc center is the user.
 */
function UserLocationOverlay({
  position,
  initials,
}: {
  position: { lat: number; lng: number };
  initials: string;
}) {
  const map = useMap();
  const tailRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);

  useHtmlOverlay(position, 50, (div) => {
    const wrap = document.createElement("div");
    wrap.style.cssText = `position:relative;width:${USER_BUBBLE}px;height:${USER_BUBBLE}px;`;

    // Tail: a full-size layer rotated around the disc center, with a white
    // triangle on its top edge (tip outward). Drawn first so the disc covers
    // its base and the two read as one bubble.
    const tail = document.createElement("div");
    tail.style.cssText = `position:absolute;inset:0;transform-origin:50% 50%;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.35));`;
    tail.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="20" viewBox="0 0 26 20" style="position:absolute;left:50%;top:-15px;margin-left:-13px;overflow:visible" aria-hidden="true"><path d="M2 19 L13 1.5 L24 19 Z" fill="#ffffff" stroke="rgba(0,0,0,0.28)" stroke-width="1.2" stroke-linejoin="round"/></svg>`;

    const disc = document.createElement("div");
    disc.style.cssText = `position:absolute;inset:0;box-sizing:border-box;border-radius:9999px;background:#ffffff;padding:${USER_RING}px;box-shadow:0 0 0 1px rgba(0,0,0,0.12),0 3px 8px rgba(0,0,0,0.22);`;

    const inner = document.createElement("div");
    inner.style.cssText =
      "width:100%;height:100%;border-radius:9999px;background:var(--accent, #1f95bc);color:#ffffff;display:flex;align-items:center;justify-content:center;font-family:Inter,-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif;font-size:15px;font-weight:700;letter-spacing:0.02em;line-height:1;user-select:none;";

    disc.appendChild(inner);
    wrap.appendChild(tail);
    wrap.appendChild(disc);
    div.appendChild(wrap);
    tailRef.current = tail;
    labelRef.current = inner;

    return () => {
      tailRef.current = null;
      labelRef.current = null;
    };
  });

  useEffect(() => {
    const el = labelRef.current;
    if (!el) return;
    if (initials) el.textContent = initials;
    else el.innerHTML = PERSON_GLYPH;
  }, [initials, map]);

  useEffect(() => {
    const tail = tailRef.current;
    if (!tail || !map) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    tail.style.transition = reduceMotion ? "none" : "transform 200ms ease-out";
    let heading: number | null = null;
    let shown: number | null = null;
    const apply = () => {
      const hide = distanceToJerusalemKm(position) < TAIL_HIDE_KM;
      tail.style.display = hide ? "none" : "block";
      const bearing = bearingToJerusalem(position);
      // With a live device heading the tip behaves like a compass needle:
      // it turns as the phone turns and points where to face. Without one,
      // it shows the direction on the north-up map.
      const target =
        heading != null
          ? needleRotation(bearing, heading)
          : normalizeDeg(bearing - (map.getHeading?.() ?? 0));
      shown = shown == null ? target : unwrapAngle(shown, target);
      tail.style.transform = `rotate(${shown}deg)`;
    };
    apply();
    const listener = map.addListener("heading_changed", apply);
    const stopHeading = watchHeading((h) => {
      heading = h;
      apply();
    });
    return () => {
      listener.remove();
      stopHeading();
    };
  }, [map, position.lat, position.lng, position]);

  return null;
}

/** Deterministic 32-bit hash of a string, used to seed the per-zone PRNG. */
function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Tiny seeded PRNG (mulberry32) — same seed always yields the same sequence. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DENSITY_DOTS_MAX = 20;
const DENSITY_DOTS_SPREAD_PX = 76;

/**
 * Display-only floor, separate from the server-side `density_min_threshold`
 * that decides whether a zone is aggregated/counted at all (shared by
 * zone_density and active_members_count, so it stays low for the textual
 * "N active members" count to stay useful with few users). A zone with
 * exactly one member scattered across a ~76px cloud is still a single,
 * fairly precisely-implied dot — don't draw it, even though the zone data
 * itself is still returned and still contributes to the text count.
 */
const DENSITY_DOTS_MIN_MEMBERS = 2;

/**
 * Scattered presence dots at a density zone's center — one small dot per
 * nearby member (capped), placed at a random (but seeded, so it doesn't
 * reshuffle on re-render) spot within the zone rather than at anyone's
 * real coordinates. The zone itself is already a blurred geohash cell, not
 * an exact location — this keeps the on-map visual from implying more
 * precision than the underlying data has.
 */
function DensityDotsOverlay({
  position,
  count,
  seed,
}: {
  position: { lat: number; lng: number };
  count: number;
  seed: string;
}) {
  const dotsContainerRef = useRef<HTMLDivElement | null>(null);

  useHtmlOverlay(position, 40, (div) => {
    const dots = document.createElement("div");
    dots.style.cssText = "position:relative;width:1px;height:1px;";
    div.appendChild(dots);
    dotsContainerRef.current = dots;

    return () => {
      dotsContainerRef.current = null;
    };
  });

  useEffect(() => {
    const container = dotsContainerRef.current;
    if (!container) return;
    container.innerHTML = "";
    const shown = Math.min(count, DENSITY_DOTS_MAX);
    const rand = mulberry32(hashString(seed));
    for (let i = 0; i < shown; i++) {
      const angle = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * DENSITY_DOTS_SPREAD_PX;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      // Soft "presence glow" rather than a hard marker-style dot (which read
      // as a miniature, confusing pin) — a blurred radial core with an
      // ambient halo, gently breathing via the shared pulse-dot keyframe,
      // staggered per-dot so a cluster doesn't pulse in lockstep.
      const size = 7 + rand() * 5;
      const dot = document.createElement("div");
      dot.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size}px;margin-left:${-size / 2}px;margin-top:${-size / 2}px;border-radius:9999px;background:radial-gradient(circle, color-mix(in oklch, var(--accent) 92%, white) 0%, var(--accent) 60%, color-mix(in oklch, var(--accent) 40%, transparent) 100%);box-shadow:0 0 ${size * 1.6}px color-mix(in oklch, var(--accent) 50%, transparent);opacity:${0.7 + rand() * 0.25};animation:pulse-dot ${2.6 + rand() * 1.4}s ease-in-out infinite;animation-delay:${(-rand() * 3).toFixed(2)}s;`;
      container.appendChild(dot);
    }
  }, [count, seed]);

  return null;
}

export function GoogleMapCanvas({
  center,
  user,
  userInitials = "",
  pins = [],
  densityHalos = [],
  theme = "light",
  recenterNonce = 0,
  className = "",
}: {
  center: { lat: number; lng: number };
  user?: { lat: number; lng: number } | null;
  /** Initials shown in the "you are here" bubble; empty → person glyph. */
  userInitials?: string;
  pins?: MapPinDatum[];
  densityHalos?: DensityHalo[];
  theme?: "light" | "dark";
  /** Bump to force pan-to-user even if coords unchanged. */
  recenterNonce?: number;
  className?: string;
}) {
  const [loadError, setLoadError] = useState<string | null>(null);

  // Google Maps calls this global when the key/referrer is rejected (RefererNotAllowedMapError).
  useEffect(() => {
    const previous = (window as Window & { gm_authFailure?: () => void }).gm_authFailure;
    (window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
      const href = typeof window !== "undefined" ? window.location.href : "";
      const keyHint = API_KEY ? `…${API_KEY.slice(-4)}` : "missing";
      setLoadError(
        `RefererNotAllowedMapError. URL=${href} clé=${keyHint}. GCP → cette clé → Application restrictions = « Sites web » (PAS « apps iOS ») → ajoute capacitor://minyannow.app/* et *://minyannow.app/* → Enregistrer. Ou mets « Aucune » pour tester.`,
      );
    };
    return () => {
      (window as Window & { gm_authFailure?: () => void }).gm_authFailure = previous;
    };
  }, []);

  useEffect(() => {
    console.info("[GoogleMap] origin", window.location.href, "key…", API_KEY?.slice(-4));
  }, []);

  if (!API_KEY) {
    return (
      <div
        className={`flex items-center justify-center text-xs text-muted-foreground p-4 ${className}`}
      >
        Google Maps key missing.
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground p-6 ${className}`}
      >
        <p className="font-medium text-ink">Carte indisponible</p>
        <p className="max-w-sm break-words opacity-80">{loadError}</p>
      </div>
    );
  }

  return (
    <div className={className}>
      <APIProvider
        apiKey={API_KEY}
        onError={(error) => {
          const message =
            error instanceof Error
              ? error.message
              : typeof error === "string"
                ? error
                : "Google Maps JavaScript API failed to load";
          setLoadError(message);
          console.error("[GoogleMap]", error);
        }}
      >
        <Map
          defaultCenter={center}
          defaultZoom={ARRIVAL_START_ZOOM}
          gestureHandling="greedy"
          disableDefaultUI
          clickableIcons={false}
          styles={mapStyleForTheme(theme)}
          style={{ width: "100%", height: "100%" }}
        >
          <ThemeStyler theme={theme} />
          <ArrivalZoom center={center} />
          <Recenter center={center} nonce={recenterNonce} />
          {densityHalos
            .filter((h) => (h.memberCount ?? 0) >= DENSITY_DOTS_MIN_MEMBERS)
            .map((h) => (
              <DensityDotsOverlay
                key={`dots-${h.id}`}
                position={{ lat: h.lat, lng: h.lng }}
                count={h.memberCount ?? 0}
                seed={h.id}
              />
            ))}
          {user && <UserLocationOverlay position={user} initials={userInitials} />}
          <ClusteredPins pins={pins} theme={theme} />
        </Map>
      </APIProvider>
    </div>
  );
}
