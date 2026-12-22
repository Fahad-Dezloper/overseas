"use client";
import type { OrderBook } from "@orbitfx/sdk";
import { useEffect, useState, useSyncExternalStore } from "react";
import { feedStatus, fetchMarkets, onBook, onStats, onTrades, type FeedStatus, type MarketStats, type Trade } from "@/lib/pro/feed";
import { useQuery } from "./useQuery";

/** Subscribes while mounted. A value is dropped as soon as the market changes, never shown for the next one. */
function useStream<T>(coin: string, on: (coin: string, f: (v: T) => void) => () => void): T | null {
  const [state, setState] = useState<{ coin: string; value: T } | null>(null);
  useEffect(() => on(coin, (value) => setState({ coin, value })), [coin, on]);
  return state?.coin === coin ? state.value : null;
}

export const useProMarkets = () => useQuery("pro:markets", fetchMarkets, { refreshMs: 20_000 });
export const useBook = (coin: string): OrderBook | null => useStream(coin, onBook);
export const useFeedStatus = (): FeedStatus => useSyncExternalStore(feedStatus.subscribe, feedStatus.get, () => "connecting" as const);

/** Streamed stats, or the polled ones until the stream delivers. */
export function useStats(coin: string): MarketStats | null {
  const live = useStream(coin, onStats);
  const polled = useProMarkets();
  return live ?? polled.data?.[coin]?.stats ?? null;
}

const MAX_TRADES = 40;
export function useTrades(coin: string): Trade[] {
  const [state, setState] = useState<{ coin: string; rows: Trade[] }>({ coin, rows: [] });
  useEffect(
    () =>
      onTrades(coin, (batch) =>
        setState((s) => {
          const old = s.coin === coin ? s.rows : [];
          // A reconnect replays recent trades.
          const known = new Set(old.map((t) => t.id));
          return { coin, rows: [...batch.filter((t) => !known.has(t.id)), ...old].sort((a, b) => b.ts - a.ts || b.id - a.id).slice(0, MAX_TRADES) };
        }),
      ),
    [coin],
  );
  return state.coin === coin ? state.rows : [];
}
