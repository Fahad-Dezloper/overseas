/** Server-side reader of GeckoTerminal's public API, with a shared cache. */
import { unstable_cache } from "next/cache";
import type { Asset } from "../assets";
import type { BaseChart, BasePrice } from "../gecko";
import { DataError, getJson } from "../horizon";
import { mergeCandles, type Candle } from "../trade/book";
import { binanceCandles } from "./binance";

const API = "https://api.geckoterminal.com/api/v2";
/** GeckoTerminal counts calls per address, so one refusal pauses every request to it. */
let pausedUntil = 0;
const inflight = new Map<string, Promise<unknown>>();

async function read<T>(path: string): Promise<T> {
  if (Date.now() < pausedUntil) throw new Error("GeckoTerminal is paused");
  try {
    return await getJson<T>(`${API}${path}`, "GeckoTerminal");
  } catch (e) {
    if (e instanceof DataError && e.status === 429) pausedUntil = Date.now() + 30_000;
    throw e;
  }
}

/**
 * Kept in Next's data cache, which survives restarts and is shared between servers. An old answer is served
 * while a new one is fetched, and stays if the fetch fails, so a chart that loaded once keeps loading.
 */
function cached<T>(path: string, seconds: number): Promise<T> {
  let running = inflight.get(path) as Promise<T> | undefined;
  if (!running) {
    running = unstable_cache(() => read<T>(path), ["gecko", path], { revalidate: seconds })().finally(() => inflight.delete(path));
    inflight.set(path, running);
  }
  return running;
}

const num = (v: string | null | undefined) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

/** Prices and daily figures by asset id. One call for every token. */
export async function basePrices(assets: Asset[]): Promise<Record<string, BasePrice>> {
  const addrs = assets.map((a) => a.base!.address.toLowerCase());
  const r = await cached<{ data: { attributes: { token_prices: Record<string, string>; h24_volume_usd?: Record<string, string>; h24_price_change_percentage?: Record<string, string> } } }>(
    `/simple/networks/base/token_price/${addrs.join(",")}?include_24hr_price_change=true&include_24hr_vol=true`,
    120,
  );
  const a = r.data.attributes;
  return Object.fromEntries(assets.map((x, i) => [x.id, { price: num(a.token_prices[addrs[i]!]), changePct: num(a.h24_price_change_percentage?.[addrs[i]!]), volume: num(a.h24_volume_usd?.[addrs[i]!]) }]));
}

/** Series read upstream. Longer bars are built from these, so a new timeframe costs no extra call. */
const SERIES = [
  { from: 86_400, path: "day?aggregate=1&limit=200", ttl: 900 },
  { from: 3_600, path: "hour?aggregate=1&limit=800", ttl: 300 },
  { from: 0, path: "minute?aggregate=5&limit=600", ttl: 120 },
];

/** Bars oldest first. Binance where the token trades there, because it is live. The pool on Base otherwise. */
export async function baseCandles(a: Asset, seconds: number): Promise<BaseChart> {
  if (a.binance) {
    const rows = await binanceCandles(a.binance, seconds).catch(() => null);
    if (rows) return { source: "binance", rows };
  }
  return { source: "pool", rows: await poolCandles(a, seconds) };
}

async function poolCandles(a: Asset, seconds: number): Promise<Candle[]> {
  const s = SERIES.find((x) => seconds >= x.from)!;
  const r = await cached<{ data: { attributes: { ohlcv_list: number[][] } } }>(`/networks/base/pools/${a.base!.pool}/ohlcv/${s.path}&currency=usd&token=${a.base!.address}`, s.ttl);
  const rows = r.data.attributes.ohlcv_list.map((c) => ({ time: c[0]!, open: c[1]!, high: c[2]!, low: c[3]!, close: c[4]!, volume: c[5]! })).sort((x, y) => x.time - y.time);
  return mergeCandles(rows, seconds); // also removes repeated timestamps, which the chart rejects
}
