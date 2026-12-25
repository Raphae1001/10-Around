import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Check, MapPin, ShieldCheck, Users } from "lucide-react";
import type { MinyanRow } from "@/hooks/use-minyanim";
import type { PeopleAroundState } from "@/hooks/use-people-around";
import { QUORUM_SIZE } from "@/lib/constants";
import { btn } from "@/components/ui-bits";
import { distanceTo, formatDistance, formatStart, prayerIcon } from "./format";

/* ------------------------------------------------------------------ */
/* People around — aggregated number only, never positions.            */
/* ------------------------------------------------------------------ */

/** Compact row for the home card. Renders nothing while unknown / on error. */
export function PeopleAroundRow({ state }: { state: PeopleAroundState }) {
  const { t } = useTranslation();
  if (state.status !== "n" && state.status !== "lt3") return null;
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="h-11 w-11 shrink-0 rounded-sm bg-accent/10 text-accent flex items-center justify-center">
        <Users className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        {state.status === "n" ? (
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="font-serif-brand text-[24px] leading-none text-ink tabular-nums">
              {state.count}
            </span>
            <span className="text-[15px] font-semibold text-ink truncate">
              {t("home.v2.peopleAround", { count: state.count })}
            </span>
          </div>
        ) : (
          <div className="text-[15px] font-semibold text-ink leading-snug">
            {t("home.v2.fewerThan3")}
          </div>
        )}
        <div className="text-[12px] text-ink-soft leading-snug truncate">
          {t("home.v2.countOnly")}
        </div>
      </div>
    </div>
  );
}

/** Larger card for the Minyanim tab (outside the map strip). */
export function PeopleAroundCard({
  state,
  onInvite,
}: {
  state: PeopleAroundState;
  onInvite: () => void;
}) {
  const { t } = useTranslation();
  if (state.status !== "n" && state.status !== "lt3") return null;
  const lt3 = state.status === "lt3";
  return (
    <div className="rounded-lg bg-surface shadow-soft overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-4">
        <div className="h-12 w-12 shrink-0 rounded-full bg-accent/10 text-accent flex items-center justify-center">
          <Users className="h-[22px] w-[22px]" />
        </div>
        <div className="min-w-0 flex-1">
          {lt3 ? (
            <>
              <div className="font-serif-brand text-[24px] leading-tight text-ink">
                {t("minyanim.fewerThan3Title")}
              </div>
              <div className="text-[13px] text-ink-soft leading-snug">
                {t("minyanim.fewerThan3Sub")}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-baseline gap-1.5 min-w-0">
                <span className="font-serif-brand text-[28px] leading-none text-ink tabular-nums">
                  {state.count}
                </span>
                <span className="text-[16px] font-semibold text-ink truncate">
                  {t("home.v2.peopleAround", { count: state.count ?? 0 })}
                </span>
              </div>
              <div className="text-[13px] text-ink-soft leading-snug mt-0.5">
                {t("minyanim.within1km")}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="border-t border-hairline px-4 min-h-11 flex items-center justify-between gap-3">
        {lt3 ? (
          <>
            <span className="text-[13px] text-ink-soft leading-snug py-2 min-w-0">
              {t("minyanim.inviteHint")}
            </span>
            <button
              type="button"
              onClick={onInvite}
              className={btn("secondary", "sm", "my-2 shrink-0")}
            >
              {t("minyanim.inviteFriends")}
            </button>
          </>
        ) : (
          <span className="text-[12px] text-ink-soft flex items-center gap-1.5 py-3">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            {t("home.v2.countOnly")}
          </span>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Nearby minyan cards                                                 */
/* ------------------------------------------------------------------ */

/** Small r12 card for the home horizontal strip: n/10, live dot, prayer, distance · start. */
export function NearbyMiniCard({
  m,
  position,
  nowMs,
}: {
  m: MinyanRow;
  position: { lat: number; lng: number } | null;
  nowMs: number;
}) {
  const { t, i18n } = useTranslation();
  const present = m.present_count ?? 1;
  const complete = present >= QUORUM_SIZE;
  const d = distanceTo(m, position);
  // "Live" only once it has started; upcoming ones show "in N min" below.
  const started = !m.scheduled_at || new Date(m.scheduled_at).getTime() <= nowMs;
  return (
    <Link
      to="/minyan"
      search={{ id: m.id }}
      className="shrink-0 w-[152px] rounded-sm bg-surface-muted px-3 py-2.5 snap-start active:scale-[0.98] transition-transform"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[17px] font-semibold tabular-nums leading-none ${complete ? "text-success" : "text-accent"}`}
        >
          {present}/{QUORUM_SIZE}
        </span>
        {started && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            {t("home.v2.live")}
          </span>
        )}
      </div>
      <div className="mt-1.5 text-[15px] font-semibold text-ink truncate">
        {t(`prayer.${m.prayer}`, { defaultValue: m.prayer })}
      </div>
      <div className="text-[12px] text-ink-soft truncate">
        {d != null ? `${formatDistance(d, i18n.language)} · ` : ""}
        {formatStart(m, nowMs, t, i18n.language)}
      </div>
    </Link>
  );
}

/** Carousel card for the Minyanim tab, with Join. */
export function LiveMinyanCard({
  m,
  position,
  nowMs,
  joined,
  conflict,
  onJoin,
}: {
  m: MinyanRow;
  position: { lat: number; lng: number } | null;
  nowMs: number;
  joined: boolean;
  conflict: boolean;
  onJoin: () => void;
}) {
  const { t, i18n } = useTranslation();
  const present = Math.min(m.present_count ?? 1, QUORUM_SIZE);
  const complete = present >= QUORUM_SIZE;
  const Icon = prayerIcon(m.prayer);
  const d = distanceTo(m, position);
  return (
    <div className="shrink-0 w-[248px] snap-start rounded-lg bg-surface shadow-soft p-4 flex flex-col gap-3">
      <Link to="/minyan" search={{ id: m.id }} className="flex items-center gap-3 min-w-0">
        <div
          className={`h-11 w-11 shrink-0 rounded-full flex items-center justify-center ${complete ? "bg-success/15 text-success" : "bg-accent/10 text-accent"}`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[16px] font-semibold text-ink truncate">
            {t(`prayer.${m.prayer}`, { defaultValue: m.prayer })}
          </div>
          <div className="text-[13px] text-ink-soft truncate">
            {d != null ? `${formatDistance(d, i18n.language)} · ` : ""}
            {formatStart(m, nowMs, t, i18n.language)}
          </div>
        </div>
        <div className="shrink-0 text-ink tabular-nums">
          <span className="font-serif-brand text-[26px] leading-none">{present}</span>
          <span className="text-[13px] text-ink-soft">/{QUORUM_SIZE}</span>
        </div>
      </Link>
      <div className="flex gap-1" aria-hidden="true">
        {Array.from({ length: QUORUM_SIZE }, (_, i) => (
          <span
            key={i}
            className={`h-1 flex-1 rounded-full ${i < present ? (complete ? "bg-success" : "bg-accent") : "bg-surface-muted"}`}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={onJoin}
        disabled={joined || conflict}
        className={btn(joined ? "secondary" : "primary", "sm", "w-full")}
      >
        {joined ? <Check strokeWidth={2.8} /> : null}
        {joined ? t("home.youreIn") : t("common.join")}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Static map strip — minyan pins only, no people, no user dot.        */
/* ------------------------------------------------------------------ */

const STRIP_RADIUS_M = 1100;

export function MinyanPinsStrip({
  center,
  minyanim,
  onOpen,
}: {
  center: { lat: number; lng: number } | null;
  minyanim: MinyanRow[];
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const pins = useMemo(() => {
    if (!center) return [];
    const mPerDegLat = 111_320;
    const mPerDegLng = 111_320 * Math.cos((center.lat * Math.PI) / 180);
    return minyanim.slice(0, 12).map((m) => {
      const dx = (m.longitude - center.lng) * mPerDegLng;
      const dy = (m.latitude - center.lat) * mPerDegLat;
      // x spans ±radius over the width, y spans ±radius/2 over the height (strip is ~2:1).
      const x = 50 + (dx / STRIP_RADIUS_M) * 45;
      const y = 50 - (dy / (STRIP_RADIUS_M / 2)) * 40;
      const present = m.present_count ?? 1;
      return {
        id: m.id,
        x: Math.min(90, Math.max(10, x)),
        y: Math.min(70, Math.max(18, y)),
        label: `${Math.min(present, QUORUM_SIZE)}/${QUORUM_SIZE}`,
        complete: present >= QUORUM_SIZE,
      };
    });
  }, [center, minyanim]);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t("minyanim.mapCaption")}
      className="relative block w-full h-[152px] rounded-lg overflow-hidden map-tile shadow-soft text-left active:scale-[0.99] transition-transform"
    >
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 360 152"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <g className="stroke-background" strokeWidth="7" opacity="0.9">
          <line x1="0" y1="40" x2="360" y2="34" />
          <line x1="0" y1="104" x2="360" y2="112" />
          <line x1="96" y1="0" x2="104" y2="152" />
          <line x1="232" y1="0" x2="224" y2="152" />
        </g>
        <g className="stroke-background" strokeWidth="3" opacity="0.7">
          <line x1="0" y1="72" x2="360" y2="70" />
          <line x1="300" y1="0" x2="312" y2="152" />
          <line x1="36" y1="0" x2="30" y2="152" />
          <line x1="160" y1="0" x2="168" y2="152" />
        </g>
        <path d="M0 132 C 90 118, 180 150, 360 128 L360 152 L0 152 Z" className="fill-accent/10" />
      </svg>
      {pins.map((p) => (
        <span
          key={p.id}
          className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-2.5 py-1 text-[13px] leading-5 font-bold tabular-nums text-white shadow-soft ring-2 ring-white ${p.complete ? "bg-success" : "bg-accent"}`}
          style={{ left: `${p.x}%`, top: `${p.y}%` }}
        >
          {p.label}
        </span>
      ))}
      <span className="absolute left-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-3 py-1.5 text-[12px] font-semibold text-ink shadow-soft">
        <MapPin className="h-3.5 w-3.5 text-accent" />
        {t("minyanim.mapCaption")}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Result ring — 10 dots, filled up to the final count.                */
/* ------------------------------------------------------------------ */

export function ResultRing({
  count,
  reached,
  size = 96,
}: {
  count: number;
  reached: boolean;
  size?: number;
}) {
  const filled = reached ? QUORUM_SIZE : Math.max(0, Math.min(count, QUORUM_SIZE));
  const shown = filled;
  const r = 40;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
        {Array.from({ length: QUORUM_SIZE }, (_, i) => {
          const a = (i / QUORUM_SIZE) * Math.PI * 2 - Math.PI / 2;
          return (
            <circle
              key={i}
              cx={50 + r * Math.cos(a)}
              cy={50 + r * Math.sin(a)}
              r={7}
              className={
                i < filled ? (reached ? "fill-success" : "fill-accent") : "fill-surface-muted"
              }
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-ink tabular-nums">
        <span className="font-serif-brand text-[26px] leading-none">{shown}</span>
        <span className="text-[12px] text-ink-soft">/{QUORUM_SIZE}</span>
      </div>
    </div>
  );
}

/** "✓ 10/10" green when reached, "6/10" grey otherwise. */
export function ResultBadge({ count, reached }: { count: number; reached: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-semibold tabular-nums ${reached ? "bg-success/15 text-success" : "bg-surface-muted text-ink-soft"}`}
    >
      {reached && <Check className="h-3.5 w-3.5" strokeWidth={2.8} />}
      {reached ? QUORUM_SIZE : Math.min(count, QUORUM_SIZE)}/{QUORUM_SIZE}
    </span>
  );
}
