import { useCallback, useEffect, useRef, useState } from "react";
import {
  getMyHistory,
  getMyHistoryStats,
  type MinyanHistoryEntry,
  type MinyanHistoryStats,
} from "@/lib/v2-api";

export type HistoryEntry = MinyanHistoryEntry;
export type HistoryStats = MinyanHistoryStats;

export const HISTORY_PAGE_SIZE = 50;

// Entries seen this session, so the detail screen opens instantly.
const entryCache = new Map<string, HistoryEntry>();

function remember(rows: HistoryEntry[]) {
  for (const r of rows) entryCache.set(r.id, r);
}

function normalize(rows: unknown): HistoryEntry[] {
  return Array.isArray(rows) ? (rows as HistoryEntry[]) : [];
}

/**
 * The signed-in user's past minyanim + stats. Every failure (RPC not deployed
 * yet, network) leaves `available` false so the screen hides the section
 * instead of showing an error.
 */
export function useHistory(enabled: boolean) {
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [stats, setStats] = useState<HistoryStats | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const [available, setAvailable] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const offsetRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const [rows, s] = await Promise.all([
        getMyHistory(HISTORY_PAGE_SIZE, 0),
        getMyHistoryStats().catch(() => null),
      ]);
      const list = normalize(rows);
      remember(list);
      offsetRef.current = list.length;
      setItems(list);
      setHasMore(list.length === HISTORY_PAGE_SIZE);
      setStats((s as HistoryStats | null) ?? null);
      setAvailable(true);
    } catch {
      setAvailable(false);
      setItems([]);
      setStats(null);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  const loadMore = useCallback(async () => {
    if (!enabled || loadingMore) return;
    setLoadingMore(true);
    try {
      const list = normalize(await getMyHistory(HISTORY_PAGE_SIZE, offsetRef.current));
      remember(list);
      offsetRef.current += list.length;
      setItems((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...list.filter((r) => !seen.has(r.id))];
      });
      setHasMore(list.length === HISTORY_PAGE_SIZE);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [enabled, loadingMore]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { items, stats, loading, loadingMore, available, hasMore, refresh, loadMore };
}

/** One entry by id: from this session's cache, else by paging through the history. */
export async function fetchHistoryEntry(id: string): Promise<HistoryEntry | null> {
  const cached = entryCache.get(id);
  if (cached) return cached;
  const PAGE = 200;
  for (let offset = 0; offset < 2000; offset += PAGE) {
    const list = normalize(await getMyHistory(PAGE, offset));
    remember(list);
    const hit = list.find((r) => r.id === id);
    if (hit) return hit;
    if (list.length < PAGE) break;
  }
  return null;
}

export function getCachedHistoryEntry(id: string): HistoryEntry | null {
  return entryCache.get(id) ?? null;
}
