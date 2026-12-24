/**
 * Typed client wrappers for the v2 database RPCs
 * (supabase/migrations/20261224120000 … 20261224124000).
 *
 * The generated `Database` types (src/integrations/supabase/types.ts) do not
 * know these functions until the migrations are applied and the types are
 * regenerated, so the RPC calls go through a narrowly-typed untyped handle
 * and the result shapes are declared here by hand. Once types.ts is
 * regenerated these wrappers keep working unchanged.
 */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { encodeGeohash } from "@/lib/geo";

type MinyanRow = Database["public"]["Tables"]["minyanim"]["Row"];
export type MinyanPrayer = Database["public"]["Enums"]["minyan_prayer"];
export type MinyanType = Database["public"]["Enums"]["minyan_type"];

type RpcError = { message: string; code?: string; details?: string | null; hint?: string | null };
type RpcResult<T> = { data: T | null; error: RpcError | null };
type UntypedRpc = <T>(fn: string, args?: Record<string, unknown>) => PromiseLike<RpcResult<T>>;

const rpc: UntypedRpc = (fn, args) =>
  (
    supabase.rpc as unknown as (
      f: string,
      a?: Record<string, unknown>,
    ) => PromiseLike<RpcResult<never>>
  )(fn, args);

/** Error thrown by every wrapper; `code` is the server's raised message when it is a known one. */
export class V2ApiError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "V2ApiError";
    this.code = code;
  }
}

const KNOWN_CODES = [
  "duplicate_nearby",
  "not authenticated",
  "already_joined_nearby_time",
  "minyan_ended",
] as const;
export type V2KnownErrorCode = (typeof KNOWN_CODES)[number];

/** PostgREST "function not found" — the v2 migration is not applied on this database yet. */
export function isRpcMissing(e: unknown): boolean {
  return e instanceof V2ApiError && e.code === "rpc_missing";
}

function toError(err: RpcError): V2ApiError {
  if (err.code === "PGRST202" || /could not find the function/i.test(err.message ?? "")) {
    return new V2ApiError("rpc_missing", err.message);
  }
  const known = KNOWN_CODES.find((c) => err.message.includes(c));
  return new V2ApiError(known ?? "unknown", err.message);
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc<T>(fn, args);
  if (error) throw toError(error);
  return data as T;
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export type MinyanHistoryEntry = {
  id: string;
  /** Kept after the minyan itself is deleted — may no longer resolve. */
  minyan_id: string | null;
  kind: Exclude<MinyanType, "stay">;
  prayer: MinyanPrayer;
  /** City only, never an address. */
  city: string | null;
  starts_at: string;
  ended_at: string | null;
  reached: boolean;
  final_count: number;
  role: "creator" | "participant";
};

export type MinyanHistoryStats = {
  total: number;
  reached: number;
  this_month: number;
  /** Start of the oldest entry, null when the history is empty. */
  since: string | null;
};

/** Past entries (ended), newest first. limit is clamped to 1..200 server-side. */
export async function getMyHistory(limit = 50, offset = 0): Promise<MinyanHistoryEntry[]> {
  const rows = await call<MinyanHistoryEntry[]>("get_my_history", {
    p_limit: limit,
    p_offset: offset,
  });
  return rows ?? [];
}

/** this_month is counted in `timeZone` (IANA name, defaults to the device's). */
export async function getMyHistoryStats(
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
): Promise<MinyanHistoryStats> {
  const rows = await call<MinyanHistoryStats[]>("get_my_history_stats", { p_tz: timeZone });
  return rows?.[0] ?? { total: 0, reached: 0, this_month: 0, since: null };
}

// ---------------------------------------------------------------------------
// People around (aggregated count only)
// ---------------------------------------------------------------------------

export type PeopleAround = { bucket: "lt3"; count: null } | { bucket: "n"; count: number };

/** Other opted-in members within 1 km. Under 3 the count is withheld ("fewer than 3"). */
export async function getPeopleAround(lat: number, lng: number): Promise<PeopleAround> {
  const res = await call<PeopleAround>("people_around", { p_lat: lat, p_lng: lng });
  if (res && res.bucket === "n" && typeof res.count === "number") return res;
  return { bucket: "lt3", count: null };
}

/** Alias of getPeopleAround. */
export const peopleAround = getPeopleAround;

// ---------------------------------------------------------------------------
// Atomic creation (creator's participant row is created server-side —
// do NOT insert it again from the client)
// ---------------------------------------------------------------------------

export type CreateScheduledMinyanParams = {
  prayer: MinyanPrayer;
  message: string | null;
  address: string;
  /** City only, used for share previews and Planned city scoping. */
  city: string | null;
  lat: number;
  lng: number;
  scheduledAt: string;
  /** Optional; the server forces scheduled_at + 10 min anyway. */
  expiresAt?: string | null;
};

/** Throws V2ApiError with code "duplicate_nearby" when a minyan exists within 200 m / ±30 min. */
export async function createScheduledMinyan(p: CreateScheduledMinyanParams): Promise<MinyanRow> {
  const rows = await call<MinyanRow[]>("create_scheduled_minyan", {
    _prayer: p.prayer,
    _message: p.message,
    _address: p.address,
    _city: p.city,
    _lat: p.lat,
    _lng: p.lng,
    _scheduled_at: p.scheduledAt,
    _expires_at: p.expiresAt ?? null,
  });
  const created = rows?.[0];
  if (!created) throw new V2ApiError("unknown", "No minyan returned");
  return created;
}

export type CreateStreetMinyanParams = {
  prayer: MinyanPrayer;
  message: string | null;
  address: string;
  city: string | null;
  lat: number;
  lng: number;
  scheduledAt: string | null;
  extraPresent: number;
  expiresAt: string;
};

/** Street ("Now") flow with city; creator joins with ready_now = true in the same transaction. */
export async function createStreetMinyanV2(p: CreateStreetMinyanParams): Promise<MinyanRow> {
  const rows = await call<MinyanRow[]>("create_street_minyan_v2", {
    _prayer: p.prayer,
    _message: p.message,
    _address: p.address,
    _city: p.city,
    _lat: p.lat,
    _lng: p.lng,
    _scheduled_at: p.scheduledAt,
    _extra_present: p.extraPresent,
    _expires_at: p.expiresAt,
  });
  const created = rows?.[0];
  if (!created) throw new V2ApiError("unknown", "No minyan returned");
  return created;
}

// ---------------------------------------------------------------------------
// "Notify me" — reuses the existing nearby-alerts opt-in (member_presence).
// The same opt-in is what makes a member count in people_around.
// ---------------------------------------------------------------------------

export async function getNotifyMeEnabled(): Promise<boolean> {
  const enabled = await call<boolean>("my_nearby_alerts");
  return enabled === true;
}

/** Opt in at the given position (stored as a coarse ~1 km geohash zone), or opt out and erase it. */
export async function setNotifyMe(
  enabled: true,
  position: { lat: number; lng: number },
): Promise<void>;
export async function setNotifyMe(enabled: false): Promise<void>;
export async function setNotifyMe(
  enabled: boolean,
  position?: { lat: number; lng: number },
): Promise<void> {
  if (!enabled) {
    await call<null>("set_nearby_alerts", { _enabled: false });
    return;
  }
  if (!position) throw new V2ApiError("unknown", "position required");
  await call<null>("set_nearby_alerts", {
    _enabled: true,
    _zone: encodeGeohash(position.lat, position.lng, 6),
  });
}
