import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { joinMinyan, type MinyanRow } from "@/hooks/use-minyanim";
import { useMyRegistrations } from "@/hooks/use-my-registrations";
import { supabase } from "@/integrations/supabase/client";
import { successHaptic } from "@/lib/haptics";
import { openDirections } from "@/lib/directions";
import { addMinyanToCalendar } from "@/lib/calendar";
import { appOrigin, shareAny } from "@/lib/share";
import { QUORUM_SIZE } from "@/lib/constants";
import { MissingPeopleSheet } from "@/components/MissingPeopleSheet";
import { minyanStartMs } from "@/lib/minyan-live";
import { findJoinConflict, isJoinSpacingError, type Registration } from "@/lib/join-rules";

/**
 * Shared "Join" flow for nearby minyanim (home list, Minyanim tab carousel):
 * "Will you show up?" dialog → join → calendar (scheduled only) → "Open directions?"
 * dialog → "Missing N people — share now" sheet when the minyan is still incomplete.
 * Also exposes the 30-min spacing conflict so callers can disable the button.
 */
export function useJoinFlow(userId: string | undefined, refreshKey?: unknown) {
  const { t } = useTranslation();
  const { registrations, refresh: refreshRegistrations } = useMyRegistrations(userId);
  const [pending, setPending] = useState<MinyanRow | null>(null);
  const [justJoined, setJustJoined] = useState<MinyanRow | null>(null);
  const [joinedIds, setJoinedIds] = useState<Set<string>>(new Set());
  /** Joined minyan still missing people → offered the share sheet once the directions dialog closes. */
  const [missingFor, setMissingFor] = useState<{ m: MinyanRow; present: number } | null>(null);
  const [missingReady, setMissingReady] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void supabase
      .from("minyan_participants")
      .select("minyan_id")
      .eq("user_id", userId)
      .then(({ data }) => {
        if (!cancelled && data) setJoinedIds(new Set(data.map((r) => r.minyan_id)));
      });
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey]);

  const conflictFor = useCallback(
    (m: MinyanRow): Registration | null =>
      joinedIds.has(m.id) ? null : findJoinConflict(registrations, m.id, minyanStartMs(m)),
    [joinedIds, registrations],
  );

  const shareMinyan = (m: MinyanRow) => {
    const prayerLabel = t(`prayer.${m.prayer}`, { defaultValue: m.prayer });
    const url = `${appOrigin()}/minyan/${m.id}`;
    const when = m.scheduled_at
      ? new Date(m.scheduled_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })
      : t("home.liveNow");
    const text = t("minyan.shareText", {
      prayer: prayerLabel,
      address: m.address ?? "",
      when,
      url,
    });
    void shareAny({ title: `10 Around — ${prayerLabel}`, text, url });
  };

  const requestJoin = useCallback((m: MinyanRow) => setPending(m), []);

  const confirmJoin = async (readyNow: boolean) => {
    if (!pending || !userId) return;
    const target = pending;
    const { error } = await joinMinyan(target.id, userId, readyNow);
    if (error) {
      if (isJoinSpacingError(error.message)) {
        toast.error(t("home.joinConflictToast"));
        void refreshRegistrations();
      } else {
        toast.error(t("home.joinError"), { description: error.message });
      }
    } else {
      void refreshRegistrations();
      void successHaptic();
      toast.success(t("home.youreIn"), { description: target.address ?? "" });
      const prayerLabel = t(`prayer.${target.prayer}`, { defaultValue: target.prayer });
      // Scheduled minyanim only (a street minyan "in 15 min" also has scheduled_at).
      if (target.type === "scheduled" && target.scheduled_at) {
        void addMinyanToCalendar(
          {
            uid: target.id,
            title: t("minyan.calendar.eventTitle", { prayer: prayerLabel }),
            start: new Date(target.scheduled_at),
            location: [target.address, target.city].filter(Boolean).join(", ") || null,
            url: `${appOrigin()}/minyan/${target.id}`,
            description: t("minyan.calendar.eventDescription"),
          },
          target.id,
        ).then((ok) => {
          if (!ok) toast.error(t("minyan.calendar.error"));
        });
      }
      const present = (target.present_count ?? 1) + 1;
      if (present < QUORUM_SIZE) {
        setMissingReady(false);
        setMissingFor({ m: target, present });
      }
      setJustJoined(target);
      setJoinedIds((s) => new Set(s).add(target.id));
    }
    setPending(null);
  };

  const dialogs: ReactNode = (
    <>
      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("home.willYouShow")}</AlertDialogTitle>
            <AlertDialogDescription>
              {pending &&
                t("home.commitText", {
                  prayer: t(`prayer.${pending.prayer}`, { defaultValue: pending.prayer }),
                  address: pending.address ?? "",
                })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("home.notYet")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmJoin(false)}>
              {t("minyan.willWait")}
            </AlertDialogAction>
            <AlertDialogAction onClick={() => void confirmJoin(true)}>
              {t("minyan.readyNow")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!justJoined}
        onOpenChange={(o) => {
          if (!o) {
            setJustJoined(null);
            setMissingReady(true);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("home.wantDirections")}</AlertDialogTitle>
            <AlertDialogDescription>
              {justJoined && t("home.openMapTo", { address: justJoined.address ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.later")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (justJoined)
                  openDirections(
                    justJoined.latitude,
                    justJoined.longitude,
                    justJoined.address ?? undefined,
                  );
                setJustJoined(null);
                setMissingReady(true);
              }}
            >
              {t("home.openDirections")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {missingFor && (
        <MissingPeopleSheet
          key={missingFor.m.id}
          minyanId={missingFor.m.id}
          userId={userId}
          eligible={missingReady}
          present={missingFor.present}
          contextLabel={t(`prayer.${missingFor.m.prayer}`, { defaultValue: missingFor.m.prayer })}
          onShare={() => shareMinyan(missingFor.m)}
        />
      )}
    </>
  );

  return { requestJoin, joinedIds, conflictFor, dialogs };
}
