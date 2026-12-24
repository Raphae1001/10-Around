import { Link, useLocation } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Home, CalendarDays, User } from "lucide-react";
import { MinyanimIcon } from "@/components/icons/MinyanimIcon";

type Item = {
  to: "/home" | "/minyanim" | "/planned" | "/profile";
  key: "home" | "minyanim" | "planned" | "profile";
};

const items: Item[] = [
  { to: "/home", key: "home" },
  { to: "/minyanim", key: "minyanim" },
  { to: "/planned", key: "planned" },
  { to: "/profile", key: "profile" },
];

function TabIcon({ k, active }: { k: Item["key"]; active: boolean }) {
  const strokeWidth = active ? 2.4 : 1.8;
  const className = `h-5 w-5 ${active ? "" : "opacity-80"}`;
  switch (k) {
    case "home":
      return <Home className={className} strokeWidth={strokeWidth} />;
    case "minyanim":
      return <MinyanimIcon className={className} strokeWidth={strokeWidth} filled={active} />;
    case "planned":
      return <CalendarDays className={className} strokeWidth={strokeWidth} />;
    case "profile":
      return <User className={className} strokeWidth={strokeWidth} />;
  }
}

/** Always pinned at the bottom of MobileFrame — 4 equal tabs, visible without scrolling. */
export function BottomNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  return (
    <div className="shrink-0 z-50 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-background/95 backdrop-blur-md border-t border-hairline">
      <nav className="bg-surface rounded-2xl shadow-lifted">
        <ul className="grid grid-cols-4 h-[60px]">
          {items.map(({ to, key }) => {
            const active = pathname === to || (to !== "/home" && pathname.startsWith(to));
            return (
              <li key={to} className="min-w-0">
                <Link
                  to={to}
                  aria-current={active ? "page" : undefined}
                  className={`h-full flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                    active ? "text-accent" : "text-ink-soft"
                  }`}
                >
                  <TabIcon k={key} active={active} />
                  <span className="max-w-full truncate px-1 leading-none">{t(`nav.${key}`)}</span>
                  {/* Reserved dot slot on every tab so icons and labels line up. */}
                  <span
                    aria-hidden="true"
                    className={`h-1 w-1 rounded-full ${active ? "bg-accent" : "bg-transparent"}`}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
