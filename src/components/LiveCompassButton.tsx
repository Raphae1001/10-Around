/**
 * Header compass: a 44pt icon button whose needle points toward the Temple
 * Mount in real time — relative to the top of the phone when the device
 * heading is available (bearing − heading), otherwise relative to north
 * with a small "N" marker. Turns success green within ALIGNED_DEG. Tapping
 * opens the detailed PrayerCompass sheet (optional, not needed to see the
 * direction).
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLiveHeading } from "@/hooks/use-live-heading";
import { tapLight } from "@/lib/haptics";
import {
  IN_JERUSALEM_METERS,
  bearingToJerusalem,
  cardinalFor,
  distanceToJerusalemKm,
  isAligned,
  needleRotation,
  unwrapAngle,
  type CompassPermission,
} from "@/lib/compass";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mql.matches);
    update();
    mql.addEventListener?.("change", update);
    return () => mql.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

type Props = {
  position: { lat: number; lng: number } | null;
  /** Element whose first tap asks for motion access (iOS). */
  gestureTarget: RefObject<HTMLElement | null>;
  /** Opens the detail sheet; receives the permission once known. */
  onOpen: () => void;
  onPermission: (p: CompassPermission) => void;
};

export function LiveCompassButton({ position, gestureTarget, onOpen, onPermission }: Props) {
  const { t } = useTranslation();
  const { heading, permission, request } = useLiveHeading(gestureTarget);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    onPermission(permission);
  }, [permission, onPermission]);

  const bearing = useMemo(() => (position ? bearingToJerusalem(position) : null), [position]);
  const inJerusalem = position
    ? distanceToJerusalemKm(position) * 1000 < IN_JERUSALEM_METERS
    : false;
  const live = heading != null;
  const aligned = bearing != null && isAligned(bearing, heading);

  // Continuous (unwrapped) rotation so the transition never spins the long way.
  const rotRef = useRef(0);
  const rotation = useMemo(() => {
    if (bearing == null) return rotRef.current;
    const next = unwrapAngle(rotRef.current, needleRotation(bearing, heading));
    rotRef.current = next;
    return next;
  }, [bearing, heading]);

  let label = t("home.compass.open");
  if (bearing != null) {
    if (aligned) label = t("home.compass.aligned");
    else if (inJerusalem) label = t("home.compass.inJerusalem");
    else
      label = t("home.compass.face", {
        cardinal: t(`home.compass.cardinal.${cardinalFor(bearing)}`),
        deg: Math.round(bearing) % 360,
      });
  }

  const needleColor = aligned ? "var(--success)" : "var(--accent)";

  return (
    <Button
      variant="icon"
      size="icon"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void tapLight();
        // Must start inside the tap: iOS only grants motion access from a user gesture.
        if (permission !== "granted" || !live) void request().then(onPermission);
        onOpen();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label={label}
      title={label}
      className="text-ink-soft"
    >
      {bearing == null ? (
        <Compass />
      ) : (
        <>
          <svg
            viewBox="0 0 28 28"
            style={{ width: 26, height: 26 }}
            aria-hidden
            className="overflow-visible"
          >
            <circle cx={14} cy={14} r={11} fill="none" stroke="currentColor" strokeWidth={1.6} />
            {live && <path d="M12.6 1.4 L15.4 1.4 L14 3.6 Z" fill="currentColor" />}
            <g
              style={{
                transform: `rotate(${rotation}deg)`,
                transformOrigin: "14px 14px",
                transition: reducedMotion ? "none" : "transform 200ms ease-out",
              }}
            >
              <path d="M14 5 L17.6 15.2 L14 13.4 L10.4 15.2 Z" fill={needleColor} />
              <path d="M14 13.4 L17.6 15.2 L14 21 L10.4 15.2 Z" fill={needleColor} opacity={0.28} />
            </g>
            <circle
              cx={14}
              cy={14}
              r={1.6}
              fill="var(--surface)"
              stroke={needleColor}
              strokeWidth={1.2}
            />
          </svg>
          {!live && (
            <span
              aria-hidden
              className="absolute top-[1px] left-1/2 -translate-x-1/2 text-[8px] font-bold leading-none text-destructive"
            >
              N
            </span>
          )}
        </>
      )}
    </Button>
  );
}
