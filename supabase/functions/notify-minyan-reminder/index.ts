// Called by pg_net from send_due_minyan_reminders() (pg_cron, every minute;
// never by a client) about 10 minutes before a scheduled minyan starts.
// Payload: { minyan_id: uuid, user_ids: uuid[] } — the participants whose
// reminder was just claimed (minyan_participants.reminder_sent_at).
//
// Message: "{Prayer} in 10 min" / "8/10, 2 missing" (or "10/10, minyan
// complete"), in the recipient's profiles.language when it is one of the
// app's 14 locales, English otherwise.
//
// Auth: same as notify-minyan-confirmed — verify_jwt at the platform level
// plus a `role` claim that must be "service_role" (the Vault key used by
// _call_edge_function), so end users can never trigger it.
//
// Delivery: direct-to-APNs, same approach and secrets as
// notify-minyan-confirmed (APNS_KEY_ID, APNS_TEAM_ID, APNS_AUTH_KEY,
// optional APNS_TOPIC / APNS_ENV). Without them pushes are counted as
// queued, not delivered. Reminders are intentionally not written to
// push_notification_log (that table drives the nearby-minyan push cap).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Recipient = { user_id: string; token: string };

const APNS_TOKEN_RE = /^[0-9a-fA-F]{64,200}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUSH_CONCURRENCY = 5;
const MAX_RECIPIENTS = 500;

type Locale =
  "en" | "fr" | "he" | "es" | "ru" | "pt" | "de" | "it" | "yi" | "ar" | "nl" | "pl" | "uk" | "ro";

type Strings = {
  shacharit: string;
  mincha: string;
  maariv: string;
  other: string;
  /** Title, {prayer} is replaced. */
  inTen: string;
  /** Body when incomplete: {count}, {missing}. */
  missing: string;
  /** Body when complete: {count}. */
  complete: string;
};

// Prayer names match src/i18n/locales/*.json ("prayer" namespace).
const STRINGS: Record<Locale, Strings> = {
  en: {
    shacharit: "Shacharit",
    mincha: "Mincha",
    maariv: "Maariv",
    other: "Minyan",
    inTen: "{prayer} in 10 min",
    missing: "{count}/10, {missing} missing",
    complete: "{count}/10, minyan complete",
  },
  fr: {
    shacharit: "Chaharit",
    mincha: "Minha",
    maariv: "Arvit",
    other: "Minyan",
    inTen: "{prayer} dans 10 min",
    missing: "{count}/10, il manque {missing}",
    complete: "{count}/10, minyan complet",
  },
  he: {
    shacharit: "שחרית",
    mincha: "מנחה",
    maariv: "מעריב",
    other: "מניין",
    inTen: "{prayer} בעוד 10 דקות",
    missing: "{count}/10, חסרים {missing}",
    complete: "{count}/10, יש מניין",
  },
  es: {
    shacharit: "Shajarit",
    mincha: "Minja",
    maariv: "Arvit",
    other: "Minyan",
    inTen: "{prayer} en 10 min",
    missing: "{count}/10, faltan {missing}",
    complete: "{count}/10, minyan completo",
  },
  ru: {
    shacharit: "Шахарит",
    mincha: "Минха",
    maariv: "Маарив",
    other: "Миньян",
    inTen: "{prayer} через 10 мин",
    missing: "{count}/10, не хватает {missing}",
    complete: "{count}/10, миньян собран",
  },
  pt: {
    shacharit: "Shacharit",
    mincha: "Mincha",
    maariv: "Maariv",
    other: "Minyan",
    inTen: "{prayer} em 10 min",
    missing: "{count}/10, faltam {missing}",
    complete: "{count}/10, minyan completo",
  },
  de: {
    shacharit: "Shacharit",
    mincha: "Mincha",
    maariv: "Maariv",
    other: "Minjan",
    inTen: "{prayer} in 10 Min.",
    missing: "{count}/10, es fehlen {missing}",
    complete: "{count}/10, Minjan vollständig",
  },
  it: {
    shacharit: "Shacharit",
    mincha: "Mincha",
    maariv: "Maariv",
    other: "Minyan",
    inTen: "{prayer} tra 10 min",
    missing: "{count}/10, ne mancano {missing}",
    complete: "{count}/10, minyan completo",
  },
  yi: {
    shacharit: "שחרית",
    mincha: "מנחה",
    maariv: "מעריב",
    other: "מנין",
    inTen: "{prayer} אין 10 מינוט",
    missing: "{count}/10, עס פעלן {missing}",
    complete: "{count}/10, דער מנין איז פול",
  },
  ar: {
    shacharit: "شاحاريت",
    mincha: "مينخا",
    maariv: "معاريف",
    other: "مينيان",
    inTen: "{prayer} بعد 10 دقائق",
    missing: "{count}/10، ينقص {missing}",
    complete: "{count}/10، المينيان مكتمل",
  },
  nl: {
    shacharit: "Shacharit",
    mincha: "Mincha",
    maariv: "Maariv",
    other: "Minjan",
    inTen: "{prayer} over 10 min",
    missing: "{count}/10, nog {missing} nodig",
    complete: "{count}/10, minjan compleet",
  },
  pl: {
    shacharit: "Shacharit",
    mincha: "Mincha",
    maariv: "Maariv",
    other: "Minjan",
    inTen: "{prayer} za 10 min",
    missing: "{count}/10, brakuje {missing}",
    complete: "{count}/10, minjan kompletny",
  },
  uk: {
    shacharit: "Шахаріт",
    mincha: "Мінха",
    maariv: "Маарів",
    other: "Міньян",
    inTen: "{prayer} за 10 хв",
    missing: "{count}/10, бракує {missing}",
    complete: "{count}/10, міньян зібрано",
  },
  ro: {
    shacharit: "Shacharit",
    mincha: "Mincha",
    maariv: "Maariv",
    other: "Minyan",
    inTen: "{prayer} în 10 min",
    missing: "{count}/10, mai lipsesc {missing}",
    complete: "{count}/10, minyan complet",
  },
};

function toLocale(lang: unknown): Locale {
  const base = String(lang ?? "")
    .toLowerCase()
    .split(/[-_]/)[0];
  return (base in STRINGS ? base : "en") as Locale;
}

function fill(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

export function reminderText(
  lang: unknown,
  prayer: string | null,
  presentCount: number,
): { title: string; body: string } {
  const s = STRINGS[toLocale(lang)];
  const key = prayer === "arvit" ? "maariv" : prayer;
  const prayerLabel =
    key === "shacharit" || key === "mincha" || key === "maariv" ? s[key] : s.other;
  const count = Math.max(0, Math.floor(presentCount));
  const missing = Math.max(0, 10 - count);
  return {
    title: fill(s.inTen, { prayer: prayerLabel }),
    body: missing > 0 ? fill(s.missing, { count, missing }) : fill(s.complete, { count }),
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

let cachedKey: CryptoKey | null = null;
let cachedJwt: { token: string; issuedAt: number } | null = null;

function base64url(bytes: Uint8Array): string {
  let str = "";
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function importApnsKey(pem: string): Promise<CryptoKey> {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, [
    "sign",
  ]);
}

async function getApnsJwt(keyId: string, teamId: string, authKeyPem: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedJwt && now - cachedJwt.issuedAt < 45 * 60) return cachedJwt.token;
  if (!cachedKey) cachedKey = await importApnsKey(authKeyPem);

  const header = { alg: "ES256", kid: keyId };
  const payload = { iss: teamId, iat: now };
  const enc = new TextEncoder();
  const signingInput =
    base64url(enc.encode(JSON.stringify(header))) +
    "." +
    base64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    cachedKey,
    enc.encode(signingInput),
  );
  const jwt = `${signingInput}.${base64url(new Uint8Array(sig))}`;
  cachedJwt = { token: jwt, issuedAt: now };
  return jwt;
}

async function sendApns(
  token: string,
  payload: { title: string; body: string; minyanId: string },
  env: { keyId: string; teamId: string; authKeyPem: string; topic: string; host: string },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const jwt = await getApnsJwt(env.keyId, env.teamId, env.authKeyPem);
  const res = await fetch(`https://${env.host}/3/device/${token}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${jwt}`,
      "apns-topic": env.topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      aps: { alert: { title: payload.title, body: payload.body }, sound: "default" },
      minyan_id: payload.minyanId,
      type: "minyan_reminder",
    }),
  });
  if (res.status === 200) return { ok: true };
  const text = await res.text().catch(() => "");
  return { ok: false, reason: `${res.status}: ${text.slice(0, 160)}` };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization") ?? "";
    if (jwtRole(authHeader) !== "service_role") {
      return json({ error: "Unauthorized" }, 401);
    }

    const APNS_KEY_ID = Deno.env.get("APNS_KEY_ID") ?? "";
    const APNS_TEAM_ID = Deno.env.get("APNS_TEAM_ID") ?? "";
    const APNS_AUTH_KEY = Deno.env.get("APNS_AUTH_KEY") ?? "";
    const APNS_TOPIC = Deno.env.get("APNS_TOPIC") || "com.raphaelkalfon.minyannow";
    const APNS_HOST =
      (Deno.env.get("APNS_ENV") ?? "production") === "sandbox"
        ? "api.sandbox.push.apple.com"
        : "api.push.apple.com";
    const apnsConfigured = Boolean(APNS_KEY_ID && APNS_TEAM_ID && APNS_AUTH_KEY);

    const body = await req.json().catch(() => ({}));
    const minyanId = body?.minyan_id as string | undefined;
    const rawIds: unknown = body?.user_ids;
    if (!minyanId || !UUID_RE.test(minyanId) || !Array.isArray(rawIds)) {
      return json({ error: "minyan_id (uuid) and user_ids (uuid[]) required" }, 400);
    }
    const requestedIds = [
      ...new Set(rawIds.filter((v): v is string => typeof v === "string" && UUID_RE.test(v))),
    ].slice(0, MAX_RECIPIENTS);
    if (requestedIds.length === 0) {
      return json({ ok: true, sent: 0, queued: 0, reason: "no_recipients" });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

    const { data: minyan, error: mErr } = await admin
      .from("minyanim")
      .select("id, prayer, present_count, expires_at")
      .eq("id", minyanId)
      .maybeSingle();
    if (mErr) return json({ error: mErr.message }, 500);
    if (!minyan || new Date(minyan.expires_at as string).getTime() <= Date.now()) {
      // Cancelled or already over between the claim and now — nothing to say.
      return json({ ok: true, sent: 0, queued: 0, reason: "minyan_gone" });
    }

    // Only people who are still participants (someone may have left since
    // the claim).
    const { data: parts } = await admin
      .from("minyan_participants")
      .select("user_id")
      .eq("minyan_id", minyanId)
      .in("user_id", requestedIds);
    const userIds = (parts ?? []).map((p) => p.user_id as string);
    if (userIds.length === 0) {
      return json({ ok: true, sent: 0, queued: 0, reason: "no_recipients" });
    }

    const [{ data: tokenRows }, { data: profileRows }] = await Promise.all([
      admin.from("user_push_tokens").select("user_id, token").in("user_id", userIds),
      admin.from("profiles").select("id, language").in("id", userIds),
    ]);
    const recipients = (tokenRows ?? []) as Recipient[];
    const langByUser = new Map<string, string | null>(
      (profileRows ?? []).map((p) => [p.id as string, (p.language as string | null) ?? null]),
    );
    const presentCount = Number(minyan.present_count ?? 0);

    type DeliveryOutcome =
      { status: "sent" } | { status: "queued" } | { status: "skipped"; reason: string };

    const outcomes = await mapWithConcurrency(
      recipients,
      PUSH_CONCURRENCY,
      async (r): Promise<DeliveryOutcome> => {
        try {
          if (APNS_TOKEN_RE.test(r.token) && apnsConfigured) {
            const text = reminderText(
              langByUser.get(r.user_id),
              minyan.prayer as string,
              presentCount,
            );
            const result = await sendApns(
              r.token,
              { title: text.title, body: text.body, minyanId: minyan.id as string },
              {
                keyId: APNS_KEY_ID,
                teamId: APNS_TEAM_ID,
                authKeyPem: APNS_AUTH_KEY,
                topic: APNS_TOPIC,
                host: APNS_HOST,
              },
            );
            if (result.ok) return { status: "sent" };
            return { status: "skipped", reason: result.reason };
          }
          return { status: "queued" };
        } catch (e) {
          return { status: "skipped", reason: (e as Error).message };
        }
      },
    );

    let sent = 0;
    let queued = 0;
    let skipped = 0;
    const deliveryErrors: string[] = [];
    for (const outcome of outcomes) {
      if (outcome.status === "sent") sent += 1;
      else if (outcome.status === "queued") queued += 1;
      else {
        skipped += 1;
        deliveryErrors.push(outcome.reason);
      }
    }

    return json({
      ok: true,
      sent,
      queued,
      skipped,
      warning: apnsConfigured ? undefined : "APNS secrets not set — pushes queued, not delivered",
      errors: deliveryErrors.slice(0, 5),
    });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

function jwtRole(bearerHeader: string): string | null {
  const token = bearerHeader.replace(/^Bearer\s+/i, "");
  const payloadSeg = token.split(".")[1];
  if (!payloadSeg) return null;
  try {
    const b64 = payloadSeg.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=")));
    return typeof json.role === "string" ? json.role : null;
  } catch {
    return null;
  }
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "content-type": "application/json" },
  });
}
