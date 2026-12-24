/**
 * Shared publish logic for the street (`create.tsx`) and scheduled
 * (`create-scheduled.tsx`) minyan-creation flows.
 *
 * create-stay.tsx is intentionally NOT covered here — it has its own,
 * separate creation shape (trip dates, prayer interests).
 *
 * Both flows go through a single atomic RPC (see
 * supabase/migrations/20261224122000_atomic_scheduled_create_and_city.sql):
 *  - Street: create_street_minyan_v2() — duplicate check, insert (with city)
 *    and the creator's participant row (ready_now = true) in one transaction.
 *  - Scheduled: create_scheduled_minyan() — same, creator row without
 *    ready_now. This closes the former check-then-insert race.
 * The creator's participant row is created server-side, so it is NOT
 * inserted again from the client.
 *
 * Until those migrations are applied on a given database, the RPCs do not
 * exist (PostgREST PGRST202): both flows then fall back to the previous v1
 * path (create_street_minyan / check + insert, then the creator's
 * participant row from the client) so publishing keeps working.
 */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import {
  createScheduledMinyan,
  createStreetMinyanV2,
  isRpcMissing,
  V2ApiError,
} from "@/lib/v2-api";

type MinyanPrayer = Database["public"]["Enums"]["minyan_prayer"];

export type PublishMinyanErrorKind = "duplicate_nearby" | "insert_failed";

export class PublishMinyanError extends Error {
  readonly kind: PublishMinyanErrorKind;
  constructor(kind: PublishMinyanErrorKind, message: string) {
    super(message);
    this.name = "PublishMinyanError";
    this.kind = kind;
  }
}

/** Pure — no Supabase call. Exposed for testing the classification logic in isolation. */
export function isDuplicateNearbyError(message: string): boolean {
  return message.includes("duplicate_nearby");
}

function toPublishError(e: unknown): PublishMinyanError {
  if (e instanceof PublishMinyanError) return e;
  const message = e instanceof Error ? e.message : String(e);
  if (
    (e instanceof V2ApiError && e.code === "duplicate_nearby") ||
    isDuplicateNearbyError(message)
  ) {
    return new PublishMinyanError("duplicate_nearby", message);
  }
  return new PublishMinyanError("insert_failed", message);
}

async function insertCreatorParticipant(minyanId: string, userId: string, readyNow: boolean) {
  const { error } = await supabase
    .from("minyan_participants")
    .insert({ minyan_id: minyanId, user_id: userId, ...(readyNow ? { ready_now: true } : {}) });
  if (error) throw new PublishMinyanError("insert_failed", error.message);
}

export type PublishStreetMinyanParams = {
  /** Only used by the v1 fallback (creator participant row). */
  userId?: string;
  prayer: MinyanPrayer;
  message: string | null;
  address: string;
  /** City only (share previews). Null when unknown. */
  city: string | null;
  lat: number;
  lng: number;
  scheduledAt: string | null;
  extraPresent: number;
  expiresAt: string;
};

/** Street flow via create_street_minyan_v2(). Returns the created minyan's id. */
export async function publishStreetMinyan(params: PublishStreetMinyanParams): Promise<string> {
  try {
    const created = await createStreetMinyanV2(params);
    return created.id;
  } catch (e) {
    if (isRpcMissing(e) && params.userId) return publishStreetMinyanV1(params, params.userId);
    throw toPublishError(e);
  }
}

async function publishStreetMinyanV1(
  params: PublishStreetMinyanParams,
  userId: string,
): Promise<string> {
  const { data, error } = await supabase.rpc("create_street_minyan", {
    _prayer: params.prayer,
    _message: params.message,
    _address: params.address,
    _lat: params.lat,
    _lng: params.lng,
    _scheduled_at: params.scheduledAt,
    _extra_present: params.extraPresent,
    _expires_at: params.expiresAt,
  });
  if (error) throw toPublishError(new Error(error.message));
  const created = data?.[0];
  if (!created) throw new PublishMinyanError("insert_failed", "No minyan returned");
  await insertCreatorParticipant(created.id, userId, true);
  return created.id;
}

export type PublishScheduledMinyanParams = {
  /** Only used by the v1 fallback (creator participant row). */
  userId?: string;
  prayer: MinyanPrayer;
  message: string | null;
  address: string;
  city: string | null;
  lat: number;
  lng: number;
  scheduledAt: string;
  expiresAt: string;
};

/** Scheduled flow via create_scheduled_minyan(). Returns the created minyan's id. */
export async function publishScheduledMinyan(
  params: PublishScheduledMinyanParams,
): Promise<string> {
  try {
    const created = await createScheduledMinyan(params);
    return created.id;
  } catch (e) {
    if (isRpcMissing(e) && params.userId) return publishScheduledMinyanV1(params, params.userId);
    throw toPublishError(e);
  }
}

async function publishScheduledMinyanV1(
  params: PublishScheduledMinyanParams,
  userId: string,
): Promise<string> {
  const { data: nearbyCount, error: rpcErr } = await supabase.rpc("count_minyanim_within", {
    lat: params.lat,
    lng: params.lng,
    radius_m: 200,
    _start: params.scheduledAt,
  });
  if (rpcErr) throw new PublishMinyanError("insert_failed", rpcErr.message);
  if ((nearbyCount ?? 0) > 0) throw new PublishMinyanError("duplicate_nearby", "duplicate_nearby");
  const { data: created, error } = await supabase
    .from("minyanim")
    .insert({
      creator_id: userId,
      type: "scheduled",
      prayer: params.prayer,
      message: params.message,
      address: params.address,
      city: params.city,
      latitude: params.lat,
      longitude: params.lng,
      is_live: false,
      scheduled_at: params.scheduledAt,
      present_count: 1,
      extra_present: 0,
      expires_at: params.expiresAt,
    })
    .select()
    .single();
  if (error) throw new PublishMinyanError("insert_failed", error.message);
  await insertCreatorParticipant(created.id, userId, false);
  return created.id;
}
