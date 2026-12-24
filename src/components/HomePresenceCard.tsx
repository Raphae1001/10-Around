import { useTranslation } from "react-i18next";
import { ChevronRight, ChevronUp, Loader2, LocateFixed, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NearbyMiniCard, PeopleAroundRow } from "@/components/minyanim/parts";
import type { PeopleAroundState } from "@/hooks/use-people-around";
import type { MinyanRow } from "@/hooks/use-minyanim";
import { tapLight } from "@/lib/haptics";

type Props = {
  people: PeopleAroundState;
  /** Minyanim within 1 km that are live now or start within the hour, soonest first. */
  nearby: MinyanRow[];
  position: { lat: number; lng: number } | null;
  nowMs: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSeeAll: () => void;
  onStart: () => void;
  onRecenter: () => void;
  recentering?: boolean;
};

/**
 * Home map bottom card (variant B): people around (count only) → minyanim to
 * join nearby (horizontal cards) → full-width "Start a minyan here".
 */
export function HomePresenceCard({
  people,
  nearby,
  position,
  nowMs,
  collapsed,
  onToggleCollapsed,
  onSeeAll,
  onStart,
  onRecenter,
  recentering = false,
}: Props) {
  const { t } = useTranslation();
  const count = nearby.length;
  const showPeople = people.status === "n" || people.status === "lt3";

  return (
    <div className="absolute bottom-3 left-4 right-4 z-20 flex flex-col gap-3 pointer-events-none">
      <div className="flex justify-end pointer-events-auto">
        <Button
          variant="icon"
          size="icon-sm"
          onClick={onRecenter}
          disabled={recentering}
          aria-label={t("home.recenter")}
        >
          {recentering ? <Loader2 className="animate-spin" /> : <LocateFixed />}
        </Button>
      </div>

      <div className="pointer-events-auto rounded-lg bg-surface shadow-lifted overflow-hidden">
        <button
          type="button"
          onClick={() => {
            void tapLight();
            onToggleCollapsed();
          }}
          aria-label={collapsed ? t("home.v2.expand") : t("home.v2.collapse")}
          aria-expanded={!collapsed}
          className="w-full h-8 flex items-center justify-center text-ink-soft"
        >
          {collapsed ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <span className="h-1 w-9 rounded-full bg-hairline" aria-hidden="true" />
          )}
        </button>

        {!collapsed && (
          <>
            {showPeople && (
              <div className="-mt-2">
                <PeopleAroundRow state={people} />
              </div>
            )}

            <div className={showPeople ? "border-t border-hairline" : ""}>
              <div className="flex items-center justify-between gap-2 ps-4 pe-1">
                <h2 className="text-[15px] font-semibold text-ink truncate">
                  {count > 0 ? t("home.v2.minyanimToJoin", { count }) : t("home.v2.noneNearby")}
                </h2>
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={onSeeAll}
                  className="shrink-0 gap-0.5"
                >
                  {t("home.v2.seeAll")}
                  <ChevronRight className="rtl:rotate-180" />
                </Button>
              </div>
              {count > 0 && (
                <div className="flex gap-2 overflow-x-auto hide-scrollbar snap-x snap-mandatory px-4 scroll-px-4">
                  {nearby.map((m) => (
                    <NearbyMiniCard key={m.id} m={m} position={position} nowMs={nowMs} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        <div className={collapsed ? "px-4 pb-4" : "px-4 pt-3 pb-4"}>
          <Button size="lg" className="w-full" onClick={onStart}>
            <Plus />
            {t("home.v2.startHere")}
          </Button>
        </div>
      </div>
    </div>
  );
}
