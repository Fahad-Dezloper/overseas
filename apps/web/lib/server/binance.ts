/** Server-side reader of Binance's public market data. No key, and no account data. */
import { getJson } from "../horizon";
import { mergeCandles, type Candle } from "../trade/book";

const API = "https://data-api.binance.vision/api/v3";
const INTERVAL: Record<number, string> = { 60: "1m", 300: "5m", 900: "15m", 3_600: "1h", 14_400: "4h", 86_400: "1d" };
/** Long enough to share one answer between visitors, short enough to look live. */
const FRESH_MS = 4_000;
const cache = new Map<string, { at: number; rows: Promise<Candle[]> }>();

type Kline = [openTime: number, open: string, high: string, low: string, close: string, volume: string, closeTime: number, quoteVolume: string, ...unknown[]];

export function parseKlines(rows: Kline[]): Candle[] {
  const bars = rows.map((k) => ({ time: Math.floor(k[0] / 1000), open: Number(k[1]), high: Number(k[2]), low: Number(k[3]), close: Number(k[4]), volume: Number(k[7]) }));
  if (!bars.length || bars.some((b) => !Object.values(b).every(Number.isFinite) || b.low <= 0)) throw new Error("Binance sent an answer that could not be read");
  return bars;
}

/** Bars oldest first, volume in dollars. */
export function binanceCandles(symbol: string, seconds: number): Promise<Candle[]> {
  const key = `${symbol}:${seconds}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.rows;
  const rows = getJson<Kline[]>(`${API}/klines?symbol=${symbol}&interval=${INTERVAL[seconds]}&limit=600`, "Binance").then((r) => mergeCandles(parseKlines(r), seconds));
  cache.set(key, { at: Date.now(), rows });
  rows.catch(() => cache.delete(key));
  return rows;
}
