import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Bell, Check, History, Loader2, MapPinOff, Plus } from "lucide-react";
import { MobileFrame } from "@/components/MobileFrame";
import { Button } from "@/components/ui/button";
import { MinyanimIcon } from "@/components/icons/MinyanimIcon";
import { LiveMinyanCard, MinyanPinsStrip, PeopleAroundCard } from "@/components/minyanim/parts";
import { HistoryCard, HistoryStatsChips } from "@/components/minyanim/history";
import { useJoinFlow } from "@/components/minyanim/useJoinFlow";
import { useAuth } from "@/hooks/use-auth";
import { useGeolocation } from "@/hooks/use-geolocation";
import { useBlockedUsers } from "@/hooks/use-blocked-users";
import { useNearbyMinyanim } from "@/hooks/use-minyanim";
import { usePeopleAround } from "@/hooks/use-people-around";
import { useHistory } from "@/hooks/use-history";
import { useNotifyPermission } from "@/hooks/use-notify-permission";
import { distanceMeters } from "@/lib/geo";
import { isLiveOnMap, isNearbySoon, minyanStartMs, NEARBY_RADIUS_M } from "@/lib/minyan-live";
import { getPresenceLevel, setPresenceLevel } from "@/lib/presence-prefs";
import { setNotifyMe } from "@/lib/v2-api";
import { shareAppInvite } from "@/lib/share";
import { tapLight } from "@/lib/haptics";
import {
  checkLocationPermission,
  openAppSettings,
  requestLocationPermission,
  type LocationPermissionState,
} from "@/lib/native";

export const Route = createFileRoute("/minyanim")({
  ssr: false,
  component: MinyanimScreen,
});

function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 min-h-11">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-soft truncate">
        {children}
      </h2>
      {right}
    </div>
  );
}

function MinyanimScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const { position, loading: geoLoading, request: requestGeo } = useGeolocation(false);
  const [permState, setPermState] = useState<LocationPermissionState | null>(null);
  const { data: allMinyanim, loading: minyanimLoading } = useNearbyMinyanim(position, 5000);
  const { blockedIds } = useBlockedUsers(userId);
  const people = usePeopleAround(position, !!user);
  const history = useHistory(!!user);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(i);
  }, []);

  useEffect(() => {
    if (!authLoading && !user) void navigate({ to: "/auth" });
  }, [authLoading, user, navigate]);

  useEffect(() => {
    void checkLocationPermission().then((perm) => {
      setPermState(perm);
      if (perm === "granted") void requestGeo();
    });
  }, [requestGeo]);

  const visible = useMemo(
    () => allMinyanim.filter((m) => isLiveOnMap(m) && !blockedIds.has(m.creator_id)),
    [allMinyanim, blockedIds],
  );
  /** Pins on the strip: live-on-map minyanim within 1 km. */
  const pinMinyanim = useMemo(
    () =>
      position
        ? visible.filter(
            (m) =>
              distanceMeters(position, { lat: m.latitude, lng: m.longitude }) <= NEARBY_RADIUS_M,
          )
        : [],
    [visible, position],
  );
  /** Carousel: same set as the home card — within 1 km, live now or within the hour. */
  const joinable = useMemo(
    () =>
      position
        ? visible
            .filter((m) => isNearbySoon(m, position, nowMs))
            .sort((a, b) => minyanStartMs(a) - minyanStartMs(b))
        : [],
    [visible, position, nowMs],
  );

  const { requestJoin, joinedIds, conflictFor, dialogs } = useJoinFlow(userId, joinable.length);

  // "Notify me" = the existing nearby-alerts opt-in.
  const [alertsOn, setAlertsOn] = useState(false);
  const [alertsBusy, setAlertsBusy] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void getPresenceLevel(userId)
      .then((l) => {
        if (!cancelled) setAlertsOn(l === "ponctual");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const { ensurePermission, primer: notifyPrimer } = useNotifyPermission(userId);

  const turnOnAlerts = useCallback(async () => {
    if (alertsOn || alertsBusy) return;
    void tapLight();
    setAlertsBusy(true);
    try {
      // Alerts are push notifications: only opt in once the OS allows them.
      if (!(await ensurePermission())) return;
      await setPresenceLevel("ponctual", userId);
      if (position) await setNotifyMe(true, position);
      setAlertsOn(true);
      toast.success(t("minyanim.alertsOn"), { description: t("minyanim.alertsOnToast") });
    } catch {
      toast.error(t("minyanim.alertsError"));
    } finally {
      setAlertsBusy(false);
    }
  }, [alertsOn, alertsBusy, ensurePermission, userId, position, t]);

  const goCreate = useCallback(() => {
    void navigate({ to: "/create", search: { from: "map" } });
  }, [navigate]);

  const turnOnLocation = useCallback(async () => {
    void tapLight();
    if (permState === "denied") {
      await openAppSettings();
      return;
    }
    const ok = await requestLocationPermission();
    setPermState(ok ? "granted" : "denied");
    if (ok) await requestGeo();
  }, [permState, requestGeo]);

  const noLocation = !position && !geoLoading && permState !== null;
  const showHistoryEmpty =
    !history.loading && history.items.length === 0 && (history.stats?.total ?? 0) === 0;

  return (
    <MobileFrame>
      <div className="px-4 pt-3 pb-8 flex flex-col gap-4">
        <header>
          <h1 className="font-serif-brand text-[34px] leading-tight text-ink">
            {t("minyanim.title")}
          </h1>
          <p className="text-[15px] text-ink-soft">{t("minyanim.subtitle")}</p>
        </header>

        {noLocation ? (
          <div className="rounded-lg bg-surface shadow-soft p-4 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 shrink-0 rounded-full bg-surface-muted text-ink-soft flex items-center justify-center">
                <MapPinOff className="h-5 w-5" />
              </div>
              <p className="text-[15px] font-semibold text-ink leading-snug">
                {t("minyanim.enableLocation")}
              </p>
            </div>
            <Button variant="primary" size="md" className="w-full" onClick={turnOnLocation}>
              {permState === "denied"
                ? t("home.locationOff.openSettings")
                : t("home.locationOff.turnOn")}
            </Button>
          </div>
        ) : !position ? (
          <div className="h-[152px] rounded-lg map-tile flex items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-accent" />
          </div>
        ) : (
          <>
            {pinMinyanim.length > 0 && (
              <MinyanPinsStrip
                center={position}
                minyanim={pinMinyanim}
                onOpen={() => void navigate({ to: "/home" })}
              />
            )}

            <PeopleAroundCard state={people} onInvite={() => shareAppInvite(t)} />

            <section>
              <SectionTitle
                right={
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-success">
                    <span className="h-2 w-2 rounded-full bg-success" />
                    {t("minyanim.live")}
                  </span>
                }
              >
                {t("minyanim.joinNow")}
                {joinable.length > 0 ? ` · ${joinable.length}` : ""}
              </SectionTitle>

              {joinable.length > 0 ? (
                <div className="-mx-4 px-4 flex gap-3 overflow-x-auto hide-scrollbar snap-x snap-mandatory scroll-px-4 pb-2 pt-1">
                  {joinable.map((m) => (
                    <LiveMinyanCard
                      key={m.id}
                      m={m}
                      position={position}
                      nowMs={nowMs}
                      joined={joinedIds.has(m.id)}
                      conflict={!!conflictFor(m)}
                      onJoin={() => {
                        void tapLight();
                        requestJoin(m);
                      }}
                    />
                  ))}
                </div>
              ) : minyanimLoading && allMinyanim.length === 0 ? (
                <div className="h-[160px] rounded-lg bg-surface shadow-soft flex items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-ink-soft" />
                </div>
              ) : (
                <div className="rounded-lg bg-surface shadow-soft px-4 py-6 flex flex-col items-center text-center">
                  <div className="h-14 w-14 rounded-full bg-accent/10 text-accent flex items-center justify-center">
                    <MinyanimIcon className="h-6 w-6" strokeWidth={2} />
                  </div>
                  <h3 className="mt-3 text-[17px] font-semibold text-ink">
                    {t("minyanim.noMinyanTitle")}
                  </h3>
                  <p className="mt-1 text-[14px] text-ink-soft leading-snug max-w-[280px]">
                    {t("minyanim.noMinyanSub")}
                  </p>
                  <div className="mt-4 flex flex-col gap-2 w-full">
                    <Button variant="primary" size="lg" className="w-full" onClick={goCreate}>
                      <Plus />
                      <span className="truncate">{t("minyanim.startMinyan")}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      className="w-full"
                      onClick={() => void turnOnAlerts()}
                      disabled={alertsBusy}
                      aria-pressed={alertsOn}
                    >
                      {alertsOn ? <Check className="text-success" /> : <Bell />}
                      <span className="truncate">
                        {alertsOn ? t("minyanim.alertsOn") : t("minyanim.notifyMe")}
                      </span>
                    </Button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {user && history.available && (
          <section>
            <SectionTitle>{t("minyanim.history")}</SectionTitle>
            {history.loading ? (
              <div className="grid grid-cols-2 gap-3">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-[136px] rounded-lg bg-surface shadow-soft animate-pulse"
                  />
                ))}
              </div>
            ) : showHistoryEmpty ? (
              <div className="rounded-lg border border-dashed border-hairline px-4 py-8 flex flex-col items-center text-center">
                <div className="h-14 w-14 rounded-full bg-surface-muted text-ink-soft flex items-center justify-center">
                  <History className="h-6 w-6" />
                </div>
                <h3 className="mt-3 text-[17px] font-semibold text-ink">
                  {t("minyanim.noHistoryTitle")}
                </h3>
                <p className="mt-1 text-[14px] text-ink-soft leading-snug max-w-[280px]">
                  {t("minyanim.noHistorySub")}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {history.stats && history.stats.total > 0 && (
                  <HistoryStatsChips stats={history.stats} />
                )}
                <div className="grid grid-cols-2 gap-3">
                  {history.items.map((h) => (
                    <HistoryCard key={h.id} entry={h} />
                  ))}
                </div>
                {history.hasMore && (
                  <Button
                    variant="tertiary"
                    size="md"
                    className="self-center"
                    onClick={() => void history.loadMore()}
                    disabled={history.loadingMore}
                  >
                    {history.loadingMore ? <Loader2 className="animate-spin" /> : null}
                    {t("minyanim.showMore")}
                  </Button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
      {dialogs}
      {notifyPrimer}
    </MobileFrame>
  );
}
