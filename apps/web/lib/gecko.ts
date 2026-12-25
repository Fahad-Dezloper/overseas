/**
 * Prices and charts of the tokens on Base. The price is read from the pools themselves, the same way an order
 * is quoted. Daily changes and charts come from Binance and GeckoTerminal through this app's own cached endpoint.
 */
import { baseClient, quotePools, REMOTE } from "@overseas/sdk";
import { assetOf, type Asset } from "./assets";
import { getJson } from "./horizon";
import type { Candle } from "./trade/book";

export interface BasePrice {
  price: number | null;
  changePct: number | null;
  /** 24 h volume in USD. */
  volume: number | null;
}

export interface BaseChart {
  source: "binance" | "pool";
  rows: Candle[];
}

const SOURCE = "The price service for Base";

/** Size of the quotes that prices are read from: small enough not to move any listed pool. */
const PROBE = 100_000_000n; // 100 USDC

/** An asset that also trades on Stellar keeps the price and history from there. */
const LISTED = REMOTE.mainnet.assets.filter((a) => assetOf("mainnet", a.symbol)?.route === "base");

async function poolPrices(): Promise<Record<string, number>> {
  const net = REMOTE.mainnet;
  const queries = LISTED.flatMap((a) => a.pools.map((pool) => ({ asset: a, pool, tokenIn: net.base.usdc, tokenOut: a.token, amountIn: PROBE })));
  const out = await quotePools(baseClient(net), queries.map(({ asset: _, ...q }) => q));
  const best: Record<string, number> = {};
  queries.forEach(({ asset }, i) => {
    if (!out[i]) return;
    const price = 100 / (Number(out[i]) / 10 ** asset.decimals);
    best[asset.symbol] = Math.min(price, best[asset.symbol] ?? Infinity);
  });
  return best;
}

/** Either source can fail without hiding what the other knows. */
export async function fetchBasePrices(): Promise<Record<string, BasePrice>> {
  const [pools, day] = await Promise.allSettled([poolPrices(), getJson<Record<string, BasePrice>>("/api/base/prices", SOURCE)]);
  if (pools.status === "rejected" && day.status === "rejected") throw day.reason;
  const daily = day.status === "fulfilled" ? day.value : {};
  const live = pools.status === "fulfilled" ? pools.value : {};
  return Object.fromEntries(
    LISTED.map(({ symbol: id }) => [id, { price: live[id] ?? daily[id]?.price ?? null, changePct: daily[id]?.changePct ?? null, volume: daily[id]?.volume ?? null }]),
  );
}
export const fetchBaseSparks = () => getJson<Record<string, number[]>>("/api/base/sparks", SOURCE);
export const fetchBaseCandles = (a: Asset, tf: string) => getJson<BaseChart>(`/api/base/candles?${new URLSearchParams({ asset: a.id, tf })}`, SOURCE);
