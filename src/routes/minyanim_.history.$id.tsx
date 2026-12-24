import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronLeft, Clock, Loader2, MapPin, User, Users } from "lucide-react";
import { MobileFrame } from "@/components/MobileFrame";
import { Button } from "@/components/ui/button";
import { ResultRing } from "@/components/minyanim/parts";
import { prayerIcon } from "@/components/minyanim/format";
import { fetchHistoryEntry, getCachedHistoryEntry, type HistoryEntry } from "@/hooks/use-history";
import { navigateBack } from "@/lib/navigate-back";
import { QUORUM_SIZE } from "@/lib/constants";

export const Route = createFileRoute("/minyanim_/history/$id")({
  ssr: false,
  component: HistoryDetail,
});

function Row({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 min-h-[52px] border-b border-hairline last:border-b-0">
      <span className="text-ink-soft shrink-0 [&_svg]:h-5 [&_svg]:w-5">{icon}</span>
      <span className="text-[15px] text-ink-soft shrink-0">{label}</span>
      <span className="ms-auto text-[15px] font-semibold text-ink text-end truncate">{value}</span>
    </div>
  );
}

function HistoryDetail() {
  const { id } = Route.useParams();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const navigate = useNavigate();
  const [entry, setEntry] = useState<HistoryEntry | null>(() => getCachedHistoryEntry(id));
  const [status, setStatus] = useState<"loading" | "ready" | "missing">(
    entry ? "ready" : "loading",
  );

  useEffect(() => {
    if (entry) return;
    let cancelled = false;
    fetchHistoryEntry(id)
      .then((e) => {
        if (cancelled) return;
        setEntry(e);
        setStatus(e ? "ready" : "missing");
      })
      .catch(() => {
        if (!cancelled) setStatus("missing");
      });
    return () => {
      cancelled = true;
    };
  }, [id, entry]);

  const goBack = () =>
    navigateBack(router.history, () => {
      void navigate({ to: "/minyanim" });
    });

  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat(i18n.language, opts).format(new Date(iso));
    } catch {
      return new Date(iso).toLocaleString();
    }
  };

  return (
    <MobileFrame>
      <div className="px-4 pt-2 pb-8 flex flex-col gap-4">
        <div>
          <Button variant="icon" size="icon" onClick={goBack} aria-label={t("common.back")}>
            <ChevronLeft className="rtl:rotate-180" />
          </Button>
        </div>

        {status === "loading" && (
          <div className="py-16 flex justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-ink-soft" />
          </div>
        )}

        {status === "missing" && (
          <div className="rounded-lg bg-surface shadow-soft px-4 py-8 text-center text-[15px] text-ink-soft">
            {t("minyanim.detail.notFound")}
          </div>
        )}

        {status === "ready" && entry && <HistoryDetailBody entry={entry} fmt={fmt} />}
      </div>
    </MobileFrame>
  );
}

function HistoryDetailBody({
  entry,
  fmt,
}: {
  entry: HistoryEntry;
  fmt: (iso: string, opts: Intl.DateTimeFormatOptions) => string;
}) {
  const { t } = useTranslation();
  const prayer = t(`prayer.${entry.prayer}`, { defaultValue: entry.prayer });
  const KindIcon = prayerIcon(entry.prayer);
  const time: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  const timeRange = entry.ended_at
    ? `${fmt(entry.starts_at, time)} – ${fmt(entry.ended_at, time)}`
    : fmt(entry.starts_at, time);
  const count = Math.min(entry.final_count, QUORUM_SIZE);

  return (
    <>
      <header>
        <h1 className="font-serif-brand text-[34px] leading-tight text-ink">{prayer}</h1>
        <p className="text-[15px] text-ink-soft">
          {t(`minyanim.detail.kindMinyan.${entry.kind}`, { defaultValue: entry.kind })} ·{" "}
          {fmt(entry.starts_at, {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </p>
      </header>

      <div className="rounded-lg bg-surface shadow-soft p-4 flex items-center gap-4">
        <ResultRing count={entry.final_count} reached={entry.reached} />
        <div className="min-w-0 flex-1">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${entry.reached ? "bg-success/15 text-success" : "bg-surface-muted text-ink-soft"}`}
          >
            {entry.reached && <Check className="h-3.5 w-3.5" strokeWidth={2.8} />}
            {entry.reached ? t("minyanim.detail.reached") : t("minyanim.detail.notReached")}
          </span>
          <p className="mt-2 text-[16px] font-semibold text-ink leading-snug">
            {entry.reached
              ? t("minyanim.detail.reachedTitle")
              : t("minyanim.detail.notReachedTitle", { count })}
          </p>
          <p className="mt-0.5 text-[13px] text-ink-soft">{timeRange}</p>
        </div>
      </div>

      <div className="rounded-lg bg-surface shadow-soft overflow-hidden">
        {entry.city && (
          <Row
            icon={<MapPin />}
            label={t("minyanim.detail.place")}
            value={t("minyanim.detail.near", { city: entry.city })}
          />
        )}
        <Row
          icon={<KindIcon />}
          label={t("minyanim.detail.type")}
          value={t(`minyanim.kind.${entry.kind}`, { defaultValue: entry.kind })}
        />
        <Row
          icon={<User />}
          label={t("minyanim.detail.you")}
          value={
            entry.role === "creator"
              ? t("minyanim.detail.roleCreator")
              : t("minyanim.detail.roleParticipant")
          }
        />
        <Row icon={<Clock />} label={t("minyanim.detail.time")} value={timeRange} />
        <Row
          icon={<Users />}
          label={t("minyanim.detail.finalCount")}
          value={`${entry.final_count}/${QUORUM_SIZE}`}
        />
      </div>
    </>
  );
}
