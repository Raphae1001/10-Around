/**
 * "Direction for prayer" bottom sheet: a compass dial whose arrow points
 * toward the Temple Mount in Jerusalem, relative to the device heading when
 * the compass is available, otherwise a static north-up dial.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Compass, MapPinOff } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  IN_JERUSALEM_METERS,
  bearingToJerusalem,
  cardinalFor,
  distanceToJerusalemKm,
  normalizeDeg,
  unwrapAngle,
  watchHeading,
  type CompassPermission,
} from "@/lib/compass";

/** No heading after this long → treat the compass as unavailable. */
const HEADING_TIMEOUT_MS = 1500;
/** Within this many degrees of the bearing, the user is facing Jerusalem. */
const ALIGNED_DEG = 8;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  position: { lat: number; lng: number } | null;
  /** Result of requestCompassPermission(), asked from the opening tap. */
  permission: CompassPermission;
};

export function PrayerCompassSheet({ open, onOpenChange, position, permission }: Props) {
  const { t } = useTranslation();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-w-[440px] mx-auto rounded-t-2xl border-0 bg-surface px-4 pt-3 pb-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))] gap-0"
      >
        <div className="mx-auto h-1 w-9 rounded-full bg-hairline" aria-hidden />
        <SheetHeader className="mt-5 pe-10 text-start space-y-0">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-accent/10 text-accent flex items-center justify-center shrink-0">
              <Compass className="h-5 w-5" strokeWidth={1.8} />
            </div>
            <SheetTitle className="text-[19px] font-semibold text-ink leading-tight">
              {t("home.compass.title")}
            </SheetTitle>
          </div>
          <SheetDescription className="sr-only">{t("home.compass.subtitle")}</SheetDescription>
        </SheetHeader>

        {open && position ? (
          <CompassBody position={position} permission={permission} />
        ) : (
          <div className="mt-6 mb-2 flex flex-col items-center text-center gap-3">
            <div className="h-12 w-12 rounded-full bg-surface-muted text-ink-soft flex items-center justify-center">
              <MapPinOff className="h-5 w-5" strokeWidth={1.8} />
            </div>
            <p className="text-[15px] leading-relaxed text-ink-soft max-w-[280px]">
              {t("home.compass.noLocation")}
            </p>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function CompassBody({
  position,
  permission,
}: {
  position: { lat: number; lng: number };
  permission: CompassPermission;
}) {
  const { t, i18n } = useTranslation();
  const bearing = useMemo(() => bearingToJerusalem(position), [position]);
  const km = useMemo(() => distanceToJerusalemKm(position), [position]);
  const inJerusalem = km * 1000 < IN_JERUSALEM_METERS;

  const [heading, setHeading] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  // Continuous (unwrapped) dial rotation so the transition takes the short way.
  const [dialRotation, setDialRotation] = useState(0);
  const dialRef = useRef(0);

  useEffect(() => {
    if (permission !== "granted") return;
    setTimedOut(false);
    let got = false;
    const timer = window.setTimeout(() => {
      if (!got) setTimedOut(true);
    }, HEADING_TIMEOUT_MS);
    const stop = watchHeading((h) => {
      got = true;
      setHeading(h);
      const next = unwrapAngle(dialRef.current, -h);
      if (Math.abs(next - dialRef.current) >= 0.5) {
        dialRef.current = next;
        setDialRotation(next);
      }
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [permission]);

  const live = permission === "granted" && heading != null;
  const showStaticNote =
    permission === "denied" || permission === "unavailable" || (timedOut && heading == null);
  const diff = live ? Math.abs(((normalizeDeg(bearing - heading) + 540) % 360) - 180) : 180;
  const aligned = live && diff <= ALIGNED_DEG;

  const kmLabel = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: km < 100 ? 1 : 0,
  }).format(km);
  const cardinal = t(`home.compass.cardinal.${cardinalFor(bearing)}`);
  const deg = Math.round(bearing) % 360;

  return (
    <div className="mt-5 flex flex-col items-center">
      <CompassDial
        bearing={bearing}
        rotation={live ? dialRotation : 0}
        live={live}
        aligned={aligned}
      />

      <div className="mt-5 text-center" aria-live="polite">
        {inJerusalem ? (
          <p className="text-[17px] font-semibold text-ink">{t("home.compass.inJerusalem")}</p>
        ) : (
          <>
            <p className="text-[22px] font-semibold text-ink tabular-nums">
              {t("home.compass.face", { cardinal, deg })}
            </p>
            <p className="mt-1 text-[15px] text-ink-soft tabular-nums">
              {t("home.compass.distance", { km: kmLabel })}
            </p>
          </>
        )}
        {aligned && (
          <p className="mt-2 text-[15px] font-semibold text-success">{t("home.compass.aligned")}</p>
        )}
      </div>

      {showStaticNote && (
        <p className="mt-4 rounded-md bg-surface-muted px-4 py-3 text-[13px] leading-relaxed text-ink-soft text-center">
          {t("home.compass.unavailable")}
        </p>
      )}
    </div>
  );
}

const SIZE = 240;
const C = 100; // viewBox center

function CompassDial({
  bearing,
  rotation,
  live,
  aligned,
}: {
  bearing: number;
  rotation: number;
  live: boolean;
  aligned: boolean;
}) {
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5);
  const letters: { label: string; angle: number }[] = [
    { label: "N", angle: 0 },
    { label: "E", angle: 90 },
    { label: "S", angle: 180 },
    { label: "W", angle: 270 },
  ];
  const arrowColor = aligned ? "var(--success)" : "var(--accent)";

  return (
    <div className="relative" style={{ width: SIZE, height: SIZE }} aria-hidden>
      <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
        {/* Fixed marker for the top of the phone */}
        {live && <path d="M93 -12 L107 -12 L100 -2 Z" fill="var(--ink)" />}

        <g
          style={{
            transform: `rotate(${rotation}deg)`,
            transformOrigin: "100px 100px",
            transition: "transform 240ms ease-out",
          }}
        >
          <circle cx={C} cy={C} r={84} fill="var(--surface-muted)" />
          <circle cx={C} cy={C} r={84} fill="none" stroke="var(--hairline)" strokeWidth={1} />
          {ticks.map((a) => {
            const major = a % 30 === 0;
            return (
              <line
                key={a}
                x1={C}
                y1={C - 84 + 3}
                x2={C}
                y2={C - 84 + (major ? 12 : 7)}
                stroke={major ? "var(--ink-soft)" : "var(--hairline)"}
                strokeWidth={major ? 1.6 : 1}
                strokeLinecap="round"
                transform={`rotate(${a} ${C} ${C})`}
              />
            );
          })}
          {letters.map((l) => {
            const r = 60;
            const rad = (l.angle * Math.PI) / 180;
            const x = C + r * Math.sin(rad);
            const y = C - r * Math.cos(rad);
            return (
              <text
                key={l.label}
                x={x}
                y={y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={l.label === "N" ? 15 : 13}
                fontWeight={l.label === "N" ? 700 : 600}
                fill={l.label === "N" ? "var(--destructive)" : "var(--ink-soft)"}
              >
                {l.label}
              </text>
            );
          })}

          {/* Arrow toward Jerusalem */}
          <g transform={`rotate(${bearing} ${C} ${C})`}>
            <line
              x1={C}
              y1={C + 18}
              x2={C}
              y2={C - 60}
              stroke={arrowColor}
              strokeWidth={5}
              strokeLinecap="round"
            />
            <path
              d={`M${C} ${C - 80} L${C + 11} ${C - 58} L${C - 11} ${C - 58} Z`}
              fill={arrowColor}
            />
            <circle
              cx={C}
              cy={C - 92}
              r={5}
              fill={arrowColor}
              stroke="var(--surface)"
              strokeWidth={2}
            />
          </g>
          <circle cx={C} cy={C} r={7} fill="var(--surface)" stroke={arrowColor} strokeWidth={3} />
        </g>
      </svg>
    </div>
  );
}
