/** Turning Horizon's records into prices in USDC per token. Pure functions. */
export interface Level {
  price: number;
  /** Amount in the asset. */
  size: number;
  /** Value of this level and every better one, in USDC. */
  total: number;
}

export interface Book {
  bids: Level[];
  asks: Level[];
  /** Middle of the best buy and sell price, or the only side there is. */
  mid: number | null;
  spreadPct: number | null;
}

interface RawLevel {
  price: string;
  price_r?: { n: number | string; d: number | string };
  amount: string;
}

/** Horizon gives ask amounts in the asset, and bid amounts in USDC. */
export function parseBook(raw: { bids: RawLevel[]; asks: RawLevel[] }): Book {
  const levels = (rows: RawLevel[], bid: boolean): Level[] => {
    let total = 0;
    return rows.map((r) => {
      const price = r.price_r ? Number(r.price_r.n) / Number(r.price_r.d) : Number(r.price);
      const size = bid ? Number(r.amount) / price : Number(r.amount);
      total += price * size;
      return { price, size, total };
    });
  };
  const bids = levels(raw.bids, true);
  const asks = levels(raw.asks, false);
  const [b, a] = [bids[0]?.price, asks[0]?.price];
  const both = a !== undefined && b !== undefined;
  return { bids, asks, mid: both ? (a + b) / 2 : (a ?? b ?? null), spreadPct: both ? ((a - b) / ((a + b) / 2)) * 100 : null };
}

export interface Candle {
  /** Start of the bar, unix seconds. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Volume in USD. */
  volume: number;
}

/** Merge bars into longer ones (4 h from 1 h). Expects oldest first. */
export function mergeCandles(rows: Candle[], seconds: number): Candle[] {
  const out: Candle[] = [];
  for (const c of rows) {
    const time = Math.floor(c.time / seconds) * seconds;
    const last = out.at(-1);
    if (last?.time === time) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
      last.volume += c.volume;
    } else out.push({ ...c, time });
  }
  return out;
}

/** Longest wick drawn, as a multiple of the usual bar height. */
const MAX_WICK = 1.5;

/**
 * Shortens wicks that are far longer than a normal bar. On Stellar anyone can print a price with a trade of a
 * fraction of a cent, and those lines would cover the chart. Opens, closes and volumes are never changed.
 */
export function trimWicks(rows: Candle[]): Candle[] {
  const heights = rows.map((c) => c.high - c.low).filter((h) => h > 0).sort((a, b) => a - b);
  const usual = heights[Math.floor(heights.length / 2)];
  if (!usual) return rows;
  return rows.map((c) => ({ ...c, high: Math.min(c.high, Math.max(c.open, c.close) + usual * MAX_WICK), low: Math.max(c.low, Math.min(c.open, c.close) - usual * MAX_WICK) }));
}

/** Price and volume change over the last 24 hours, from hourly bars (oldest first). */
export function dayStats(rows: Candle[], now: number): { changePct: number | null; volume: number } {
  const from = now - 86_400;
  const day = rows.filter((c) => c.time + 3_600 > from);
  const before = rows.filter((c) => c.time + 3_600 <= from).at(-1);
  const start = before?.close ?? day[0]?.open;
  const end = day.at(-1)?.close;
  return { changePct: start && end ? (end / start - 1) * 100 : null, volume: day.reduce((s, c) => s + c.volume, 0) };
}

/** An open Stellar offer as a limit order on `asset`. Null when it is not asset against USDC. */
export interface OpenOrder {
  id: string;
  side: "buy" | "sell";
  assetId: string;
  /** USDC per token. */
  price: number;
  /** Remaining amount in the asset. */
  size: number;
  createdAt: number;
}
