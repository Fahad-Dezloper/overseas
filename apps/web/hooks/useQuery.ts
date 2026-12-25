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
/** Before the first answer, on the server too, so a screen starts with its skeleton. */
const PENDING: Snapshot<never> = { ...EMPTY, loading: true };
/** A polled read that failed is tried again after this long, instead of a whole interval. */
const RETRY_MS = 15_000;

function snap(e: Entry): Snapshot<unknown> {
  const loading = e.data === undefined && (!!e.inflight || !e.error);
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
        setTimeout(() => e.error && e.intervals.size > 0 && !idle() && void load(key), RETRY_MS);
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
  // A hidden tab or a lost connection does not poll; both are refreshed when they come back.
  if (Number.isFinite(ms) && ms > 0) e.timer = setInterval(() => idle() || void load(key), ms);
}

const idle = () => document.hidden || !navigator.onLine;

/** Refresh everything on screen that is polled and older than its own interval. */
function catchUp() {
  if (idle()) return;
  for (const [key, e] of cache) {
    const ms = Math.min(...e.intervals.values());
    if (Number.isFinite(ms) && (e.error || Date.now() - e.updatedAt > ms)) void load(key);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", catchUp);
  document.addEventListener("visibilitychange", catchUp);
}

export function revalidate(prefix: string): void {
  for (const key of cache.keys()) if (key.startsWith(prefix)) void load(key);
}

/** Puts a pushed answer into the cache, as if it had just been fetched. */
export function push<T>(key: string, next: (old: T | undefined) => T | undefined): void {
  const e = cache.get(key);
  if (!e) return;
  const data = next(e.data as T | undefined);
  if (data === undefined || data === e.data) return;
  e.data = data;
  e.error = undefined;
  e.updatedAt = Date.now();
  notify(e);
}

export function useQuery<T>(key: string | null, fetcher: () => Promise<T>, opts: { refreshMs?: number } = {}): Snapshot<T> & { refetch: () => Promise<void> } {
  if (key && !cache.has(key)) {
    const e: Entry = { updatedAt: 0, fetcher, subs: new Set(), intervals: new Map(), snapshot: PENDING };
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
  const s = useSyncExternalStore(subscribe, getSnap, () => (key ? PENDING : EMPTY)) as Snapshot<T>;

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
