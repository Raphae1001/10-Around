import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Moon, SunMedium, X } from "lucide-react";
import { MobileFrame } from "@/components/MobileFrame";
import { Wordmark } from "@/components/Logo";
import { GoogleMapCanvas, type MapPinDatum } from "@/components/GoogleMap";
import { LocationPrimerDialog } from "@/components/LocationPrimerDialog";
import { PrayerCompassSheet } from "@/components/PrayerCompass";
import { LiveCompassButton } from "@/components/LiveCompassButton";
import type { CompassPermission } from "@/lib/compass";
import { initialsFor } from "@/lib/initials";
import { supabase } from "@/integrations/supabase/client";
import { HomePresenceCard } from "@/components/HomePresenceCard";
import { LocationOffCard } from "@/components/LocationOffCard";
import { HomeNearbyList } from "@/components/HomeNearbyList";
import { Button } from "@/components/ui/button";
import { usePeopleAround } from "@/hooks/use-people-around";
import { SUPPORTED_LANGS, type LangCode } from "@/i18n";
import { useTheme } from "@/hooks/use-theme";
import { useAuth } from "@/hooks/use-auth";
import { useGeolocation } from "@/hooks/use-geolocation";
import { useBlockedUsers } from "@/hooks/use-blocked-users";
import { usePresence } from "@/hooks/use-presence";
import { useNearbyMinyanim } from "@/hooks/use-minyanim";
import { QUORUM_SIZE } from "@/lib/constants";
import { tapLight } from "@/lib/haptics";
import { getAppPref, setAppPref } from "@/lib/app-prefs";
import { isLiveOnMap, isNearbySoon, minyanStartMs } from "@/lib/minyan-live";
import {
  checkLocationPermission,
  openAppSettings,
  requestLocationPermission,
  type LocationPermissionState,
} from "@/lib/native";

const CARD_COLLAPSED_KEY = "home:card-collapsed";

export const Route = createFileRoute("/home")({
  ssr: false,
  component: Home,
});

const PRIMER_SEEN_KEY = "minyan:location-primer-seen";
const FALLBACK_CENTER = { lat: 32.0853, lng: 34.7818 };

/** Nearby list sheet — never full-screen; map stays visible. */
type ListSheet = "closed" | "peek" | "half" | "tall";
const LIST_SHEET_HEIGHT: Record<Exclude<ListSheet, "closed">, string> = {
  peek: "min(38vh, 300px)",
  half: "52vh",
  tall: "68vh",
};
const LIST_SHEET_ORDER: Exclude<ListSheet, "closed">[] = ["peek", "half", "tall"];

function Home() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { theme, toggle: toggleTheme } = useTheme();
  const { position, loading: geoLoading, request: requestGeo } = useGeolocation(false);
  const { data: allMinyanim } = useNearbyMinyanim(position, 5000);
  const { blockedIds } = useBlockedUsers(user?.id);
  const minyanim = useMemo(
    () => allMinyanim.filter((m) => isLiveOnMap(m) && !blockedIds.has(m.creator_id)),
    [allMinyanim, blockedIds],
  );
  const { refresh: refreshPresence } = usePresence(position, !!user, user?.id);
  const [primerOpen, setPrimerOpen] = useState(false);
  const [permState, setPermState] = useState<LocationPermissionState | null>(null);
  const [listSheet, setListSheet] = useState<ListSheet>("closed");
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [compassOpen, setCompassOpen] = useState(false);
  const [compassPermission, setCompassPermission] = useState<CompassPermission>("pending");
  const openCompass = useCallback(() => setCompassOpen(true), []);
  const homeRef = useRef<HTMLDivElement | null>(null);
  const [userInitials, setUserInitials] = useState("");
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNowTick(Date.now()), 15_000);
    return () => clearInterval(i);
  }, []);
  /** "N minyanim near you": live now or starting within the hour, within 1 km. */
  const nearbySoon = useMemo(
    () =>
      position
        ? minyanim
            .filter((m) => isNearbySoon(m, position, nowTick))
            .sort((a, b) => minyanStartMs(a) - minyanStartMs(b))
        : [],
    [minyanim, position, nowTick],
  );
  const people = usePeopleAround(position, !!user);
  const refreshPeople = people.refresh;
  const [cardCollapsed, setCardCollapsed] = useState(false);
  useEffect(() => {
    void getAppPref(CARD_COLLAPSED_KEY).then((v) => setCardCollapsed(v === "1"));
  }, []);
  const toggleCard = useCallback(() => {
    setCardCollapsed((c) => {
      void setAppPref(CARD_COLLAPSED_KEY, c ? "0" : "1");
      return !c;
    });
  }, []);
  const currentLang = (i18n.language?.split("-")[0] as LangCode) || "en";
  const pendingCreateRef = useRef(false);
  const allowingRef = useRef(false);
  const listDragStartY = useRef<number | null>(null);
  const listDragStartState = useRef<Exclude<ListSheet, "closed">>("peek");

  const openListSheet = useCallback(() => {
    void tapLight();
    setListSheet("peek");
  }, []);

  const closeListSheet = useCallback(() => {
    setListSheet("closed");
  }, []);

  const onListSheetDragStart = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (listSheet === "closed") return;
      listDragStartY.current = e.clientY;
      listDragStartState.current = listSheet;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [listSheet],
  );

  const onListSheetDragEnd = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (listDragStartY.current == null) return;
    const dy = e.clientY - listDragStartY.current;
    listDragStartY.current = null;
    const from = listDragStartState.current;
    const idx = LIST_SHEET_ORDER.indexOf(from);
    if (dy < -48) {
      setListSheet(LIST_SHEET_ORDER[Math.min(idx + 1, LIST_SHEET_ORDER.length - 1)]);
    } else if (dy > 48) {
      if (idx <= 0) setListSheet("closed");
      else setListSheet(LIST_SHEET_ORDER[idx - 1]);
    }
  }, []);

  // Name for the initials in the "you are here" bubble.
  // Guests (no name yet) get the initial of the localized "Guest" label, so
  // the blue disc always shows letters.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const guestInitials = initialsFor(null, null, t("profile.guest"));
    setUserInitials((prev) => prev || guestInitials);
    void supabase.rpc("get_my_profile").then(({ data }) => {
      if (cancelled) return;
      const row = Array.isArray(data) ? data[0] : data;
      setUserInitials(
        initialsFor(row?.first_name, row?.last_name, row?.display_name) || guestInitials,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [user, t]);

  useEffect(() => {
    if (!authLoading && !user) navigate({ to: "/auth" });
  }, [authLoading, user, navigate]);

  useEffect(() => {
    void (async () => {
      const perm = await checkLocationPermission();
      setPermState(perm);
      if (perm === "granted") {
        void requestGeo();
        return;
      }
      const seen = await getAppPref(PRIMER_SEEN_KEY);
      if (!seen) setPrimerOpen(true);
    })();
  }, [requestGeo]);

  const goToCreate = useCallback(() => {
    navigate({ to: "/create", search: { from: "map" } });
  }, [navigate]);

  const [refreshingPos, setRefreshingPos] = useState(false);
  const refreshPosition = useCallback(async () => {
    void tapLight();
    setRefreshingPos(true);
    try {
      await requestGeo();
      await refreshPresence();
      void refreshPeople();
      setRecenterNonce((n) => n + 1);
    } finally {
      setRefreshingPos(false);
    }
  }, [requestGeo, refreshPresence, refreshPeople]);

  const handlePrimerAllow = useCallback(async () => {
    allowingRef.current = true;
    await setAppPref(PRIMER_SEEN_KEY, "1");
    setPrimerOpen(false);
    const ok = await requestLocationPermission();
    setPermState(ok ? "granted" : "denied");
    if (ok) await requestGeo();
    if (pendingCreateRef.current) {
      pendingCreateRef.current = false;
      goToCreate();
    }
    allowingRef.current = false;
  }, [requestGeo, goToCreate]);

  const center = position ?? FALLBACK_CENTER;
  // Every minyan pin shows "registered / 10" — the same present_count the
  // minyan page displays — accent while open, success green once complete.
  const pins: MapPinDatum[] = useMemo(
    () =>
      minyanim.map((m) => {
        const present = Math.max(0, Math.min(m.present_count ?? 1, QUORUM_SIZE));
        return {
          id: m.id,
          lat: m.latitude,
          lng: m.longitude,
          label: `${present}/${QUORUM_SIZE}`,
          tone: present >= QUORUM_SIZE ? "success" : "gold",
          onClick: () => navigate({ to: "/minyan", search: { id: m.id } }),
        } satisfies MapPinDatum;
      }),
    [minyanim, navigate],
  );

  /** Location is off: explain what is missing and let the user turn it on. */
  const locationOff = !position && !geoLoading && permState !== null && permState !== "granted";
  const turnOnLocation = useCallback(async () => {
    void tapLight();
    if (permState === "prompt") {
      allowingRef.current = true;
      const ok = await requestLocationPermission();
      setPermState(ok ? "granted" : "denied");
      if (ok) await requestGeo();
      allowingRef.current = false;
    } else {
      // iOS only shows its permission dialog once; after a refusal the user must use Settings.
      await openAppSettings();
    }
  }, [permState, requestGeo]);

  // Back from the Settings app: pick up a permission the user just turned on.
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState !== "visible") return;
      void checkLocationPermission().then((perm) => {
        setPermState(perm);
        if (perm === "granted") void requestGeo();
      });
    };
    document.addEventListener("visibilitychange", recheck);
    return () => document.removeEventListener("visibilitychange", recheck);
  }, [requestGeo]);

  return (
    <MobileFrame bg="map">
      <div ref={homeRef} className="flex-1 relative min-h-0">
        {geoLoading && !position ? (
          <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-10">
            <Loader2 className="h-6 w-6 animate-spin text-accent" />
          </div>
        ) : (
          <GoogleMapCanvas
            center={center}
            user={position}
            userInitials={userInitials}
            pins={pins}
            theme={theme}
            recenterNonce={recenterNonce}
            className="absolute inset-0"
          />
        )}

        {/* Header — wordmark + round surface control (theme) */}
        <div className="absolute top-0 left-0 right-0 z-50 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-4 flex items-center justify-between pointer-events-none bg-gradient-to-b from-background/90 via-background/50 to-transparent">
          <Wordmark className="text-[22px] pointer-events-auto" legacyFont />
          <div className="flex items-center gap-2 pointer-events-auto relative z-50">
            <LiveCompassButton
              position={position}
              gestureTarget={homeRef}
              onOpen={openCompass}
              onPermission={setCompassPermission}
            />
            <Button
              variant="icon"
              size="icon"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void tapLight();
                toggleTheme();
              }}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={t("common.toggleTheme")}
              className="text-ink-soft"
            >
              {theme === "dark" ? <SunMedium /> : <Moon />}
            </Button>
            <label className="relative h-11 w-11 rounded-full bg-surface shadow-soft flex items-center justify-center text-[13px] font-semibold uppercase text-ink cursor-pointer active:scale-[0.98]">
              {currentLang}
              <select
                aria-label={t("common.chooseLanguage")}
                value={currentLang}
                onChange={(e) => void i18n.changeLanguage(e.target.value)}
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
              >
                {SUPPORTED_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.native}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {locationOff && (
          <LocationOffCard
            denied={permState === "denied"}
            onTurnOn={turnOnLocation}
            onStart={goToCreate}
          />
        )}

        {position && listSheet === "closed" && (
          <HomePresenceCard
            people={people}
            nearby={nearbySoon}
            position={position}
            nowMs={nowTick}
            collapsed={cardCollapsed}
            onToggleCollapsed={toggleCard}
            onSeeAll={openListSheet}
            onStart={goToCreate}
            onRecenter={() => void refreshPosition()}
            recentering={refreshingPos}
          />
        )}

        {/* Nearby list — snap sheet (peek / half / tall), drag to resize or close */}
        {listSheet !== "closed" && user && (
          <>
            <button
              type="button"
              aria-label={t("common.cancel")}
              className="absolute inset-0 z-30 bg-transparent"
              onClick={closeListSheet}
            />
            <div
              role="dialog"
              aria-label={t("home.orJoinNearby")}
              style={{ height: LIST_SHEET_HEIGHT[listSheet] }}
              className="absolute left-0 right-0 bottom-0 z-40 bg-surface rounded-t-2xl border-t border-border shadow-lifted flex flex-col overflow-hidden transition-[height] duration-300 ease-out"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                onPointerDown={onListSheetDragStart}
                onPointerUp={onListSheetDragEnd}
                onPointerCancel={onListSheetDragEnd}
                className="relative shrink-0 pt-2.5 pb-1 px-5 cursor-grab active:cursor-grabbing select-none touch-none"
              >
                <div className="flex justify-center">
                  <button
                    type="button"
                    aria-label={t("home.presence.openList")}
                    onClick={() => {
                      const idx = LIST_SHEET_ORDER.indexOf(listSheet);
                      setListSheet(
                        LIST_SHEET_ORDER[Math.min(idx + 1, LIST_SHEET_ORDER.length - 1)],
                      );
                    }}
                    className="h-1.5 w-12 rounded-full bg-muted"
                  />
                </div>
                <button
                  type="button"
                  onClick={closeListSheet}
                  aria-label={t("common.cancel")}
                  className="absolute right-2 top-0 h-11 w-11 flex items-center justify-center active:scale-[0.96]"
                >
                  <span className="h-7 w-7 rounded-full bg-muted text-muted-foreground flex items-center justify-center">
                    <X className="h-3.5 w-3.5" />
                  </span>
                </button>
              </div>
              <div className="flex-1 min-h-0 flex flex-col">
                <HomeNearbyList position={position} userId={user.id} />
              </div>
            </div>
          </>
        )}
      </div>

      <PrayerCompassSheet
        open={compassOpen}
        onOpenChange={setCompassOpen}
        position={position}
        permission={compassPermission}
      />
      <LocationPrimerDialog open={primerOpen} onAllow={() => void handlePrimerAllow()} />
    </MobileFrame>
  );
}
