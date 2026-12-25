"use client";
/**
 * One market as it moves: order book, trades and price, pushed by Stellar and Binance and read from the pools
 * on Base. Always the real market, also on testnet, where only the money is for testing.
 */
import { useEffect, useMemo, useState } from "react";
import { realAsset, type Asset } from "@/lib/assets";
import { fetchTick, streamTick } from "@/lib/binance";
import { fetchBaseTrades, fetchPoolBook } from "@/lib/gecko";
import { fetchBook, fetchTrades, streamBook, streamTrades, type MarketTrade, type Timeframe } from "@/lib/horizon";
import { connect, livePrice, recordTick, withLive, type Book, type Candle } from "@/lib/trade/book";
import { useCandles } from "./useMarkets";
import { useNow } from "./useNow";
import { push, useQuery } from "./useQuery";

const LEVELS = 50;
const KEPT_TRADES = 100;
const onStellar = (a: Asset) => a.route === "stellar";

const depthKey = (a: Asset) => `depth:${a.id}`;
const tradesKey = (a: Asset) => `tape:${a.id}`;
const tickKey = (a: Asset) => `tick:${a.id}`;

/** Polling only fills in when a stream is down, except for pools, which have none. */
export function useDepth(asset: Asset) {
  const a = realAsset(asset);
  return useQuery<Book>(depthKey(a), () => (onStellar(a) ? fetchBook("mainnet", a, LEVELS) : fetchPoolBook(a)), { refreshMs: onStellar(a) ? 20_000 : 4_000 });
}

export function useTape(asset: Asset) {
  const a = realAsset(asset);
  return useQuery<MarketTrade[]>(tradesKey(a), () => (onStellar(a) ? fetchTrades("mainnet", a) : fetchBaseTrades(a)), { refreshMs: onStellar(a) ? 30_000 : 20_000 });
}

function useVisible(): boolean {
  const [visible, set] = useState(true);
  useEffect(() => {
    const read = () => set(!document.hidden);
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, []);
  return visible;
}

/** Opens the streams of a market. Used once per page; everything else reads the shared answers. */
export function useStreams(asset: Asset): void {
  const a = realAsset(asset);
  const visible = useVisible();
  useEffect(() => {
    if (!visible) return;
    const close: (() => void)[] = [];
    if (onStellar(a)) {
      close.push(streamBook("mainnet", a, LEVELS, (b) => push<Book>(depthKey(a), () => b)));
      close.push(streamTrades("mainnet", a, (t) => push<MarketTrade[]>(tradesKey(a), (old) => (old?.some((x) => x.id === t.id) ? old : [t, ...(old ?? [])].slice(0, KEPT_TRADES)))));
    }
    if (a.binance) close.push(streamTick(a.binance, (p) => push<number | null>(tickKey(a), () => p)));
    return () => close.forEach((f) => f());
  }, [a, visible]);
}

export function useLivePrice(asset: Asset): number | null {
  const a = realAsset(asset);
  const tick = useQuery<number | null>(a.binance ? tickKey(a) : null, () => fetchTick(a.binance!), { refreshMs: 10_000 });
  const depth = useDepth(a);
  const tape = useTape(a);
  if (a.binance && !tick.error) return tick.data ?? null;
  return livePrice(depth.data, tape.data?.[0]?.price);
}

/** One-minute bars of the prices seen since the page was opened, by asset. */
const seen = new Map<string, Candle[]>();

/** Bars of the chosen length, the last one moving with the live price. */
export function useBars(asset: Asset, tf: Timeframe) {
  const a = realAsset(asset);
  const q = useCandles(a, tf);
  const price = useLivePrice(a);
  const now = useNow();
  const rows = q.data?.rows;
  const bars = useMemo(() => {
    if (!rows) return undefined;
    let live = seen.get(a.id);
    if (!live) seen.set(a.id, (live = []));
    if (price !== null && now) recordTick(live, price, now);
    return connect(withLive(rows, live, tf.sec));
  }, [rows, price, now, a, tf]);
  return { ...q, bars, price };
}
