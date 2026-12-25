/** Server-side reader of Kraken's public market data. No key, and no account data. */
import { getJson } from "../horizon";
import { mergeCandles, type Candle } from "../trade/book";

const API = "https://api.kraken.com/0/public/OHLC";
/** Long enough to share one answer between visitors, short enough to look live. */
const FRESH_MS = 4_000;
const cache = new Map<string, { at: number; rows: Promise<Candle[]> }>();

type Bar = [time: number, open: string, high: string, low: string, close: string, average: string, volume: string, count: number];
interface Answer {
  error?: string[];
  result?: Record<string, Bar[] | number>;
}

export function parseBars(r: Answer): Candle[] {
  const rows = Object.values(r.result ?? {}).find(Array.isArray);
  if (!rows?.length) throw new Error(`Kraken sent no bars: ${r.error?.join(", ") ?? ""}`);
  const bars = rows.map((k) => ({ time: k[0], open: Number(k[1]), high: Number(k[2]), low: Number(k[3]), close: Number(k[4]), volume: Number(k[6]) * Number(k[4]) }));
  if (bars.some((b) => !Object.values(b).every(Number.isFinite) || b.low <= 0)) throw new Error("Kraken sent an answer that could not be read");
  return bars;
}

/** Bars oldest first, volume in dollars. */
export function krakenCandles(symbol: string, seconds: number): Promise<Candle[]> {
  const key = `${symbol}:${seconds}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.rows;
  const rows = getJson<Answer>(`${API}?pair=${symbol.replace("/", "")}&interval=${seconds / 60}`, "Kraken").then((r) => mergeCandles(parseBars(r), seconds));
  cache.set(key, { at: Date.now(), rows });
  rows.catch(() => cache.delete(key));
  return rows;
}
