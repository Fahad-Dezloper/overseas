/**
 * Prices and charts of the tokens on Base. The price is read from the pools themselves, the same way an order
 * is quoted. Daily changes and charts come from Binance and GeckoTerminal through this app's own cached endpoint.
 */
import { baseClient, quotePools, REMOTE } from "@overseas/sdk";
import { assetOf, type Asset } from "./assets";
import { getJson, type MarketTrade } from "./horizon";
import { ladder, type Book, type Candle } from "./trade/book";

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

/** Order sizes the pool is asked about, as a share of the largest order allowed. */
const STEPS = [0.002, 0.005, 0.01, 0.02, 0.04, 0.07, 0.11, 0.16, 0.22, 0.3, 0.4, 0.55, 0.75, 1];

/**
 * What a pool charges for growing orders, laid out like an order book: each level is the next slice of the
 * order and the price paid for that slice. One pool only, because an order goes through one pool.
 */
export async function fetchPoolBook(a: Asset): Promise<Book> {
  const net = REMOTE.mainnet;
  const token = net.assets.find((x) => x.symbol === a.id);
  if (!token) throw new Error(`${a.code} has no pool on Base.`);
  const client = baseClient(net);
  const usdc = STEPS.map((s) => BigInt(Math.round(s * (a.limitUsdc ?? 10_000))) * 1_000_000n);
  const bought = await quotePools(client, token.pools.flatMap((pool) => usdc.map((amountIn) => ({ pool, tokenIn: net.base.usdc, tokenOut: token.token, amountIn }))));
  const n = STEPS.length;
  // The pool that gives the most for a middle-sized order.
  const mid = Math.floor(n / 2);
  const best = token.pools.map((_, i) => i).sort((x, y) => Number(bought[y * n + mid] ?? 0n) - Number(bought[x * n + mid] ?? 0n))[0]!;
  const asks = bought.slice(best * n, best * n + n);
  // Selling what each step bought gives the other side, at the same sizes.
  const sizes = asks.filter((v) => v > 0n);
  const sold = await quotePools(client, sizes.map((amountIn) => ({ pool: token.pools[best]!, tokenIn: token.token, tokenOut: net.base.usdc, amountIn })));
  const unit = 10 ** token.decimals;
  return ladder(
    asks.map((v, i) => ({ size: Number(v) / unit, usd: Number(usdc[i]) / 1e6 })),
    sold.map((v, i) => ({ size: Number(sizes[i]) / unit, usd: Number(v) / 1e6 })),
  );
}

export const fetchBaseTrades = (a: Asset) => getJson<MarketTrade[]>(`/api/base/trades?${new URLSearchParams({ asset: a.id })}`, SOURCE);
export const fetchBaseSparks = () => getJson<Record<string, number[]>>("/api/base/sparks", SOURCE);
export const fetchBaseCandles = (a: Asset, tf: string) => getJson<BaseChart>(`/api/base/candles?${new URLSearchParams({ asset: a.id, tf })}`, SOURCE);
