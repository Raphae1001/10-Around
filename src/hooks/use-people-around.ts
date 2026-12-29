import { useCallback, useEffect, useRef, useState } from "react";
import { getPeopleAround } from "@/lib/v2-api";

/**
 * Aggregated number of other members within 1 km — never positions.
 *   loading  first fetch in flight
 *   lt3      fewer than 3 (count withheld by the server)
 *   n        `count` people (>= 3)
 *   unknown  no position, RPC missing or failed → callers hide the row
 */
export type PeopleAroundState =
  | { status: "loading"; count: null }
  | { status: "lt3"; count: null }
  | { status: "n"; count: number }
  | { status: "unknown"; count: null };

const REFRESH_MS = 60_000;

// Last answer per coarse position (~1 km), so switching tabs doesn't flash.
const cache = new Map<string, PeopleAroundState>();
const keyOf = (p: { lat: number; lng: number }) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;

export function usePeopleAround(
  position: { lat: number; lng: number } | null,
  enabled = true,
): PeopleAroundState & { refresh: () => Promise<void> } {
  const [state, setState] = useState<PeopleAroundState>(() =>
    position
      ? (cache.get(keyOf(position)) ?? { status: "loading", count: null })
      : { status: "unknown", count: null },
  );
  const posRef = useRef(position);
  posRef.current = position;

  const refresh = useCallback(async () => {
    const p = posRef.current;
    if (!p || !enabled) {
      setState({ status: "unknown", count: null });
      return;
    }
    let next: PeopleAroundState = { status: "unknown", count: null };
    try {
      const res = await getPeopleAround(p.lat, p.lng);
      if (res?.bucket === "lt3") next = { status: "lt3", count: null };
      else if (res?.bucket === "n" && typeof res.count === "number" && res.count >= 3)
        next = { status: "n", count: res.count };
    } catch {
      // RPC not deployed yet or network error: stay silent, hide the row.
    }
    cache.set(keyOf(p), next);
    setState(next);
  }, [enabled]);

  const lat = position?.lat;
  const lng = position?.lng;
  useEffect(() => {
    void refresh();
    if (lat == null || lng == null || !enabled) return;
    const i = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(i);
    // Coarse position key: re-fetch only when the user moved ~1 km.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, enabled, lat?.toFixed(2), lng?.toFixed(2)]);

  return { ...state, refresh } as PeopleAroundState & { refresh: () => Promise<void> };
}
