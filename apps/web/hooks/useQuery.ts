"use client";
/**
 * Tiny shared-cache data hook: one fetch per key no matter how many components read it, optional
 * polling while mounted, and `revalidate(prefix)` to refresh after a transaction.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";

interface Entry {
  data?: unknown;
  error?: Error;
  updatedAt: number;
  inflight?: Promise<void>;
  fetcher: () => Promise<unknown>;
  subs: Set<() => void>;
  intervals: Map<symbol, number>;
  timer?: ReturnType<typeof setInterval>;
  snapshot: Snapshot<unknown>;
}

export interface Snapshot<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  updatedAt: number;
}

const cache = new Map<string, Entry>();
const EMPTY: Snapshot<never> = { data: undefined, error: undefined, loading: false, updatedAt: 0 };

function snap(e: Entry): Snapshot<unknown> {
  const loading = !!e.inflight && e.data === undefined;
  const s = e.snapshot;
  if (s.data === e.data && s.error === e.error && s.loading === loading && s.updatedAt === e.updatedAt) return s;
  e.snapshot = { data: e.data, error: e.error, loading, updatedAt: e.updatedAt };
  return e.snapshot;
}

function notify(e: Entry) {
  snap(e);
  e.subs.forEach((f) => f());
}

function load(key: string): Promise<void> {
  const e = cache.get(key);
  if (!e) return Promise.resolve();
  if (e.inflight) return e.inflight;
  e.inflight = e
    .fetcher()
    .then(
      (data) => {
        e.data = data;
        e.error = undefined;
        e.updatedAt = Date.now();
      },
      (err: unknown) => {
        e.error = err instanceof Error ? err : new Error(String(err));
      },
    )
    .finally(() => {
      e.inflight = undefined;
      notify(e);
    });
  notify(e);
  return e.inflight;
}

function reschedule(key: string, e: Entry) {
  if (e.timer) clearInterval(e.timer);
  e.timer = undefined;
  const ms = Math.min(...e.intervals.values());
  if (Number.isFinite(ms) && ms > 0) e.timer = setInterval(() => void load(key), ms);
}

export function revalidate(prefix: string): void {
  for (const key of cache.keys()) if (key.startsWith(prefix)) void load(key);
}

/** Write data into the cache (e.g. from a WebSocket push). */
export function mutateCache<T>(key: string, update: (prev: T | undefined) => T | undefined): void {
  const e = cache.get(key);
  if (!e) return;
  e.data = update(e.data as T | undefined);
  e.updatedAt = Date.now();
  notify(e);
}

export function useQuery<T>(key: string | null, fetcher: () => Promise<T>, opts: { refreshMs?: number } = {}): Snapshot<T> & { refetch: () => Promise<void> } {
  if (key && !cache.has(key)) {
    const e: Entry = { updatedAt: 0, fetcher, subs: new Set(), intervals: new Map(), snapshot: EMPTY };
    cache.set(key, e);
  }
  if (key) cache.get(key)!.fetcher = fetcher;

  const subscribe = useCallback(
    (fn: () => void) => {
      if (!key) return () => undefined;
      const e = cache.get(key)!;
      e.subs.add(fn);
      return () => e.subs.delete(fn);
    },
    [key],
  );
  const getSnap = useCallback(() => (key ? snap(cache.get(key)!) : EMPTY), [key]);
  const s = useSyncExternalStore(subscribe, getSnap, () => EMPTY) as Snapshot<T>;

  const refreshMs = opts.refreshMs ?? 0;
  useEffect(() => {
    if (!key) return;
    const e = cache.get(key)!;
    if (e.data === undefined || Date.now() - e.updatedAt > Math.max(2_000, refreshMs || 10_000)) void load(key);
    const id = Symbol();
    if (refreshMs > 0) {
      e.intervals.set(id, refreshMs);
      reschedule(key, e);
    }
    return () => {
      e.intervals.delete(id);
      reschedule(key, e);
    };
  }, [key, refreshMs]);

  const refetch = useCallback(() => (key ? load(key) : Promise.resolve()), [key]);
  return { ...s, refetch };
}
