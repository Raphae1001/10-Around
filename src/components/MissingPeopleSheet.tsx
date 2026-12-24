/**
 * "Missing N people — share now" bottom sheet, shown once per minyan right
 * after the user creates or joins a minyan that is not complete yet.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Share, Users } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { btn } from "@/components/ui-bits";
import { getAppPref, setAppPref } from "@/lib/app-prefs";
import { QUORUM_SIZE } from "@/lib/constants";

const PREF_PREFIX = "missingSheet.shown.";

type Props = {
  minyanId: string | undefined;
  userId: string | undefined;
  /** True right after this user created or joined the minyan, while it is live and incomplete. */
  eligible: boolean;
  present: number;
  /** e.g. "Mincha · live now" */
  contextLabel?: string;
  onShare: () => void;
};

export function MissingPeopleSheet({
  minyanId,
  userId,
  eligible,
  present,
  contextLabel,
  onShare,
}: Props) {
  const { t } = useTranslation();
  const [open, onOpenChange] = useState(false);
  const missing = Math.max(0, QUORUM_SIZE - present);

  // Once per minyan per user (stored in app prefs, survives WebView storage eviction).
  useEffect(() => {
    if (!eligible || !minyanId || !userId) return;
    const key = `${PREF_PREFIX}${userId}.${minyanId}`;
    let cancelled = false;
    void getAppPref(key).then((shown) => {
      if (cancelled || shown === "1") return;
      onOpenChange(true);
      void setAppPref(key, "1");
    });
    return () => {
      cancelled = true;
    };
  }, [eligible, minyanId, userId]);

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
              <Users className="h-5 w-5" strokeWidth={1.8} />
            </div>
            <SheetTitle className="text-[19px] font-semibold text-ink leading-tight">
              {t("minyan.missingSheet.title", { count: missing })}
            </SheetTitle>
          </div>
          <SheetDescription className="mt-4 text-[15px] leading-relaxed text-ink-soft">
            {t("minyan.missingSheet.body")}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 grid grid-cols-10 gap-1.5" aria-hidden>
          {Array.from({ length: QUORUM_SIZE }).map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full ${i < present ? "bg-accent" : "bg-surface-muted"}`}
            />
          ))}
        </div>
        <div className="mt-2 flex items-center justify-between text-[13px] text-ink-soft">
          <span>{t("minyan.missingSheet.joined", { count: present, total: QUORUM_SIZE })}</span>
          {contextLabel && <span className="truncate ms-3">{contextLabel}</span>}
        </div>

        <div className="mt-6 space-y-2">
          <button
            type="button"
            onClick={() => {
              onShare();
              onOpenChange(false);
            }}
            className={btn("primary", "lg", "w-full")}
          >
            <Share /> {t("minyan.missingSheet.shareNow")}
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className={btn("tertiary", "md", "w-full text-ink-soft")}
          >
            {t("minyan.missingSheet.notNow")}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
