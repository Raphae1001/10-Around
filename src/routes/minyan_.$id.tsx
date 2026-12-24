/**
 * Public, logged-out-safe landing page for a shared minyan link
 * (`{appOrigin}/minyan/{id}`, the exact URL src/lib/share.ts generates).
 *
 * If the app is installed, iOS/Android universal links intercept this URL
 * before it ever loads and open the real in-app details screen instead —
 * this route only renders for people without the app (or link-preview
 * crawlers like WhatsApp's, which never run JS and need the head() tags
 * below present in the initial server-rendered HTML).
 *
 * Deliberately reads only public_minyan_summary() — coarse fields, never
 * exact address/lat-lng/creator_id — so this page can't be used to bulk-scrape
 * what the RLS fix in 20260726121500_close_world_read_rls.sql just closed.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Users, Download, CalendarPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { appOrigin } from "@/lib/share";
import { Logo } from "@/components/Logo";
import { BRAND_BLUE, BRAND_TEXT, BRAND_TEXT_SOFT } from "@/lib/brand";
import { QUORUM_SIZE } from "@/lib/constants";
import { btn } from "@/components/ui-bits";
import { icsFromHash, openIcsInBrowser } from "@/lib/calendar";

type PublicSummary = {
  id: string;
  type: "street" | "stay" | "scheduled";
  prayer: "shacharit" | "mincha" | "arvit" | "maariv" | "other";
  city: string | null;
  present_count: number;
  scheduled_at: string | null;
  confirmed_at: string | null;
  is_live: boolean;
  expires_at: string;
  /** IANA zone of the minyan, if the RPC exposes it (optional — no time shown otherwise). */
  time_zone?: string | null;
} | null;

const PRAYER_LABEL: Record<string, string> = {
  shacharit: "Shacharit",
  mincha: "Mincha",
  arvit: "Maariv",
  maariv: "Maariv",
  other: "Prayer",
};

const NEEDED = QUORUM_SIZE;

function dayKey(d: Date, timeZone: string): string {
  return d.toLocaleDateString("en-CA", { timeZone });
}

/**
 * "Live now" / "Today 13:30" / "Tomorrow 07:00" / "Fri 13:30" in the minyan's
 * own time zone. Rendered server-side for crawlers, so without a known zone
 * we show no clock time rather than a wrong one.
 */
function whenLabel(m: NonNullable<PublicSummary>): string | null {
  if (!m.scheduled_at) return m.is_live ? "Live now" : null;
  const tz = m.time_zone;
  if (!tz) return null;
  try {
    const at = new Date(m.scheduled_at);
    const now = new Date();
    const time = at.toLocaleTimeString("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
    });
    if (dayKey(at, tz) === dayKey(now, tz)) return `Today ${time}`;
    if (dayKey(at, tz) === dayKey(new Date(now.getTime() + 86_400_000), tz))
      return `Tomorrow ${time}`;
    return `${at.toLocaleDateString("en-GB", { timeZone: tz, weekday: "short" })} ${time}`;
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/minyan_/$id")({
  ssr: true,
  loader: async ({ params }): Promise<PublicSummary> => {
    const { data } = await supabase.rpc("public_minyan_summary", { _id: params.id }).maybeSingle();
    return (data as PublicSummary) ?? null;
  },
  head: ({ loaderData, params }) => {
    const m = loaderData;
    const url = `${appOrigin()}/minyan/${params.id}`;
    const image = `${appOrigin()}/og/og-minyan.png`;
    const imageMeta = [
      { property: "og:image", content: image },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "10 Around — minyan forming" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: image },
    ];
    if (!m) {
      return {
        meta: [
          { title: "Minyan — 10 Around" },
          { name: "description", content: "Join a minyan on 10 Around." },
          { property: "og:url", content: url },
          ...imageMeta,
        ],
      };
    }
    const prayerLabel = PRAYER_LABEL[m.prayer] ?? "Minyan";
    // City only — never the street or neighborhood (privacy).
    const title = [`${m.present_count}/${NEEDED}`, prayerLabel, whenLabel(m), m.city]
      .filter(Boolean)
      .join(" · ");
    const description = m.confirmed_at
      ? "This minyan is confirmed — join now on 10 Around."
      : `${m.present_count}/${NEEDED} confirmed so far — help make the minyan on 10 Around.`;
    return {
      meta: [
        { title: `${title} — 10 Around` },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        ...imageMeta,
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
      ],
    };
  },
  component: PublicMinyanPage,
});

/**
 * "Add to calendar" hand-off from the native app (see lib/calendar.ts): the
 * .ics arrives in the URL fragment, which never reaches the server.
 */
function useIcsFromHash(): string | null {
  const [ics, setIcs] = useState<string | null>(null);
  useEffect(() => {
    const found = icsFromHash(window.location.hash);
    if (!found) return;
    setIcs(found);
    openIcsInBrowser(found);
  }, []);
  return ics;
}

function CalendarHandoff({ ics }: { ics: string }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => openIcsInBrowser(ics)}
      className={btn("primary", "lg", "mt-8 w-full max-w-xs")}
    >
      <CalendarPlus /> {t("minyan.calendar.add")}
    </button>
  );
}

function PublicMinyanPage() {
  const m = Route.useLoaderData();
  const { id } = Route.useParams();
  const ics = useIcsFromHash();

  if (!m) {
    return (
      <div className="min-h-dvh w-full flex flex-col items-center justify-center px-8 text-center bg-background">
        <Logo size={56} />
        <h1 className="font-semibold text-xl mt-6" style={{ color: BRAND_TEXT }}>
          This minyan is no longer available.
        </h1>
        {ics && <CalendarHandoff ics={ics} />}
        <Link to="/" className={btn("tertiary", "md", "mt-4")}>
          Open 10 Around
        </Link>
      </div>
    );
  }

  const count = m.present_count ?? 0;
  const confirmed = !!m.confirmed_at || count >= NEEDED;
  const prayerLabel = PRAYER_LABEL[m.prayer] ?? "Minyan";
  const inAppUrl = `/minyan?id=${encodeURIComponent(id)}`;

  return (
    <div className="min-h-dvh w-full flex flex-col items-center px-4 pt-[max(3.5rem,calc(env(safe-area-inset-top)+1rem))] pb-[max(2.5rem,calc(env(safe-area-inset-bottom)+1rem))] text-center bg-background">
      <Logo size={56} />

      <div
        className="font-semibold text-6xl leading-none tabular-nums mt-8"
        style={{ color: BRAND_BLUE }}
      >
        {count}
        <span className="opacity-40">/{NEEDED}</span>
      </div>
      <div className="text-xs uppercase tracking-[0.25em] mt-3" style={{ color: BRAND_TEXT_SOFT }}>
        {confirmed ? "Confirmed minyan" : "Forming now"}
      </div>

      <h1 className="font-semibold text-2xl mt-6 max-w-xs" style={{ color: BRAND_TEXT }}>
        {prayerLabel}
        {m.city ? ` · ${m.city}` : ""}
      </h1>
      <p className="text-sm mt-2 max-w-xs leading-relaxed" style={{ color: BRAND_TEXT_SOFT }}>
        {confirmed
          ? "This minyan is happening — join on 10 Around to see exactly where."
          : `${count} of ${NEEDED} confirmed so far. Open the app to join and see the location.`}
      </p>

      <div className="flex items-center gap-1.5 mt-6 text-sm" style={{ color: BRAND_TEXT_SOFT }}>
        <Users className="h-4 w-4" />
        {count} {count === 1 ? "person" : "people"}
      </div>

      {ics && <CalendarHandoff ics={ics} />}
      <a
        href={inAppUrl}
        className={btn(
          ics ? "secondary" : "primary",
          "lg",
          `${ics ? "mt-2" : "mt-10"} w-full max-w-xs`,
        )}
      >
        <Download />
        Open in 10 Around
      </a>
      <Link to="/" className={btn("tertiary", "sm", "mt-2 text-ink-soft")}>
        Don't have the app? Get 10 Around
      </Link>
    </div>
  );
}
