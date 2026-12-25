"use client";
/** Live prices for every listed asset, from Stellar's order books and the pools on Base. */
import { assetsOf, realAsset, XLM, type Asset } from "@/lib/assets";
import { poolPrice } from "@/lib/chain/router";
import type { NetworkId } from "@/lib/config";
import { fetchBaseCandles, fetchBasePrices, fetchBaseSparks, type BaseChart, type BasePrice } from "@/lib/gecko";
import { fetchBook, fetchCandles, type Timeframe } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";
import { fetchReferences } from "@/lib/reference";
import { dayStats, type Candle } from "@/lib/trade/book";
import { useQuery } from "./useQuery";

export interface MarketStat {
  /** USD per token. Null when nobody is quoting it. */
  price: number | null;
  changePct: number | null;
  /** 24 h volume in USD. */
  volume: number | null;
  /** Closes of the last day, oldest first. */
  spark: number[];
}

type Stats = Record<string, MarketStat>;
const DAY = 86_400;
/** The Spot screen measures the day from the same bars, so both show one number. */
const QUARTER = 900;

async function stellarStat(n: NetworkId, a: Asset): Promise<MarketStat> {
  const real = realAsset(a);
  // A test asset keeps its own price, and shows the daily change of the real one.
  const bars = real.route === "stellar" ? fetchCandles(real, "15m") : fetchBaseCandles(real, "15m").then((c) => c.rows);
  // The price comes from the order book, so it is shown even when the history is not available.
  const [book, quarters] = await Promise.all([fetchBook(n, a, 1), bars.catch((): Candle[] => [])]);
  const now = Date.now() / 1000;
  const recent = quarters.filter((c) => c.time > now - 2 * DAY);
  const day = dayStats(recent, now, QUARTER);
  // With orders on one side only, a single small order would set the price, so other sources come first.
  const mid = book.spreadPct === null ? null : book.mid;
  // Demo assets often have no orders on the test exchange, but they do trade in the router's pools.
  const pool = a.test && mid === null ? await poolPrice(a.code).catch(() => null) : null;
  return {
    price: mid ?? pool ?? (a.test ? null : recent.at(-1)?.close) ?? book.mid,
    changePct: quarters.length ? day.changePct : null,
    volume: a.test ? null : day.volume,
    spark: recent.filter((c) => c.time > now - DAY).map((c) => c.close),
  };
}

/** One failing market does not hide the others. Only a total failure is an error. */
async function stellarStats(n: NetworkId): Promise<Stats> {
  const list = [...assetsOf(n).filter((a) => a.route === "stellar"), XLM]; // XLM is priced for the portfolio
  const settled = await Promise.allSettled(list.map((a) => stellarStat(n, a)));
  const out: Stats = {};
  settled.forEach((r, i) => r.status === "fulfilled" && (out[list[i]!.id] = r.value));
  const failed = settled.find((r) => r.status === "rejected");
  if (failed && Object.keys(out).length === 0) throw failed.reason;
  return out;
}

export function useMarkets() {
  const { id } = useNetwork();
  const stellar = useQuery<Stats>(`markets:${id}`, () => stellarStats(id), { refreshMs: 60_000 });
  // Tokens on Base have no testnet market, so testnet shows their real price too.
  const base = useQuery<Record<string, BasePrice>>("markets:base", fetchBasePrices, { refreshMs: 30_000 });
  const sparks = useQuery("markets:base-sparks", fetchBaseSparks, { refreshMs: 120_000 });
  const stats: Stats = { ...stellar.data };
  for (const [k, v] of Object.entries(base.data ?? {})) stats[k] = { ...v, spark: sparks.data?.[k] ?? [] };
  return {
    stats,
    loadingOf: (a: Asset) => (a.route === "base" ? base.loading : stellar.loading),
    errorOf: (a: Asset) => (a.route === "base" ? base.error : stellar.error),
    error: stellar.error ?? base.error,
    refetch: () => Promise.all([stellar.refetch(), base.refetch()]),
  };
}

export function useBook(a: Asset) {
  const { id } = useNetwork();
  return useQuery(a.route === "stellar" ? `book:${id}:${a.id}` : null, () => fetchBook(id, a), { refreshMs: 10_000 });
}

/** Bars of the real asset on mainnet, also for test assets. */
export function useCandles(asset: Asset, tf: Timeframe) {
  const a = realAsset(asset);
  const stellar = a.route === "stellar";
  return useQuery<{ source: "stellar" | BaseChart["source"]; rows: Candle[] }>(`candles:${a.route}:${a.id}:${tf.id}`, () => (stellar ? fetchCandles(a, tf.id).then((rows) => ({ source: "stellar" as const, rows })) : fetchBaseCandles(a, tf.id)), { refreshMs: a.kraken ? 10_000 : stellar ? 30_000 : 45_000 });
}

/** Chainlink prices of the real assets, by asset id. */
export const useReferences = () => useQuery("references", fetchReferences, { refreshMs: 60_000 });
