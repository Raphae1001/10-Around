import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import type { HistoryEntry, HistoryStats } from "@/hooks/use-history";
import { formatHistoryDate, prayerIcon } from "./format";
import { ResultBadge } from "./parts";

/** total joined · ✓ reached · this month · since <date>. */
export function HistoryStatsChips({ stats }: { stats: HistoryStats }) {
  const { t, i18n } = useTranslation();
  const chip =
    "inline-flex items-center gap-1.5 h-9 shrink-0 rounded-full border border-hairline bg-surface px-3.5 text-[13px] font-semibold text-ink";
  let since: string | null = null;
  if (stats.since) {
    try {
      since = new Intl.DateTimeFormat(i18n.language, { month: "short", year: "numeric" }).format(
        new Date(stats.since),
      );
    } catch {
      since = null;
    }
  }
  return (
    <div className="-mx-4 px-4 flex gap-2 overflow-x-auto hide-scrollbar">
      <span className={chip}>{t("minyanim.statJoined", { count: stats.total })}</span>
      <span className={`${chip} text-success`}>
        <Check className="h-4 w-4" strokeWidth={2.6} />
        {t("minyanim.statReached", { count: stats.reached })}
      </span>
      <span className={chip}>{t("minyanim.statMonth", { count: stats.this_month })}</span>
      {since && (
        <span className={`${chip} font-medium text-ink-soft`}>
          {t("minyanim.statSince", { date: since })}
        </span>
      )}
    </div>
  );
}

/** Compact grid card: icon, result, prayer, date, city (if any), kind. */
export function HistoryCard({ entry }: { entry: HistoryEntry }) {
  const { t, i18n } = useTranslation();
  const Icon = prayerIcon(entry.prayer);
  return (
    <Link
      to="/minyanim/history/$id"
      params={{ id: entry.id }}
      className="rounded-lg bg-surface shadow-soft p-3.5 flex flex-col gap-1 min-w-0 active:scale-[0.98] transition-transform"
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span
          className={`h-9 w-9 shrink-0 rounded-full flex items-center justify-center ${entry.reached ? "bg-success/15 text-success" : "bg-surface-muted text-ink-soft"}`}
        >
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <ResultBadge count={entry.final_count} reached={entry.reached} />
      </div>
      <div className="text-[16px] font-semibold text-ink truncate">
        {t(`prayer.${entry.prayer}`, { defaultValue: entry.prayer })}
      </div>
      <div className="text-[13px] text-ink-soft truncate">
        {formatHistoryDate(entry.starts_at, i18n.language)}
      </div>
      {entry.city && (
        <div className="text-[13px] text-ink-soft truncate">
          {t("minyanim.detail.near", { city: entry.city })}
        </div>
      )}
      <span className="mt-1.5 self-start rounded-[6px] bg-surface-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-soft">
        {t(`minyanim.kind.${entry.kind}`, { defaultValue: entry.kind })}
      </span>
    </Link>
  );
}
