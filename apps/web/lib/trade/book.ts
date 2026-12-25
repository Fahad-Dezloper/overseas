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
  return toBook(levels(raw.bids, true), levels(raw.asks, false));
}

function toBook(bids: Level[], asks: Level[]): Book {
  const [b, a] = [bids[0]?.price, asks[0]?.price];
  const both = a !== undefined && b !== undefined;
  return { bids, asks, mid: both ? (a + b) / 2 : (a ?? b ?? null), spreadPct: both ? ((a - b) / ((a + b) / 2)) * 100 : null };
}

/** A book from what growing orders cost in total. Each level is the part added by one step. */
export function ladder(asks: { size: number; usd: number }[], bids: { size: number; usd: number }[]): Book {
  const levels = (steps: { size: number; usd: number }[]): Level[] =>
    steps.flatMap((s, i) => {
      const before = steps[i - 1] ?? { size: 0, usd: 0 };
      const [size, usd] = [s.size - before.size, s.usd - before.usd];
      return size > 0 && usd > 0 ? [{ price: usd / size, size, total: s.usd }] : [];
    });
  return toBook(levels(bids), levels(asks));
}

/** Levels rounded to `step` and added up. Asks round up and bids down, so no level looks better than it is. */
export function groupLevels(rows: Level[], step: number, side: "bid" | "ask"): Level[] {
  const out: Level[] = [];
  for (const l of rows) {
    const ticks = l.price / step;
    const near = Math.round(ticks);
    const price = (Math.abs(ticks - near) < 1e-6 ? near : side === "ask" ? Math.ceil(ticks) : Math.floor(ticks)) * step;
    const last = out.at(-1);
    if (last && Math.abs(last.price - price) < step / 2) {
      last.size += l.size;
      last.total = l.total;
    } else out.push({ price, size: l.size, total: l.total });
  }
  return out;
}

/** Up to this gap between buyers and sellers, the middle of the two is the price. */
const TIGHT_PCT = 0.3;

/** The price right now: the middle of a tight book. In a wide one the last trade, kept between buyers and sellers. */
export function livePrice(book: Book | undefined, lastTrade: number | undefined): number | null {
  const [bid, ask] = [book?.bids[0]?.price, book?.asks[0]?.price];
  if (!book || bid === undefined || ask === undefined) return lastTrade ?? book?.mid ?? null;
  if ((book.spreadPct ?? 0) <= TIGHT_PCT || lastTrade === undefined) return book.mid;
  return Math.min(Math.max(lastTrade, bid), ask);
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

/** Adds a live price to one-minute bars, in place. Returns false when nothing changed. */
export function recordTick(bars: Candle[], price: number, now: number): boolean {
  const time = Math.floor(now / 60) * 60;
  const last = bars.at(-1);
  if (last && last.time > time) return false;
  if (last?.time === time) {
    if (last.close === price) return false;
    last.high = Math.max(last.high, price);
    last.low = Math.min(last.low, price);
    last.close = price;
    return true;
  }
  const open = last?.close ?? price;
  bars.push({ time, open, high: Math.max(open, price), low: Math.min(open, price), close: price, volume: 0 });
  return true;
}

/**
 * Traded bars with the live ones on top. Trades win for every finished bar, and the bar being formed follows
 * the live price. Bars in which nobody traded stay flat at the last price, so time runs evenly.
 */
export function withLive(rows: Candle[], live: Candle[], seconds: number, max = 600): Candle[] {
  const byTime = new Map(rows.map((c) => [c.time, c]));
  const merged = mergeCandles(live, seconds);
  const newest = merged.at(-1);
  for (const l of merged) {
    const traded = byTime.get(l.time);
    if (!traded) byTime.set(l.time, l);
    else if (l === newest) byTime.set(l.time, { ...traded, high: Math.max(traded.high, l.high), low: Math.min(traded.low, l.low), close: l.close });
  }
  const all = [...byTime.values()].sort((a, b) => a.time - b.time);
  const end = all.at(-1)?.time;
  if (end === undefined) return [];
  const out: Candle[] = [];
  const from = end - (max - 1) * seconds;
  for (const c of all) {
    let last = out.at(-1);
    while (last && last.time + seconds < c.time) {
      last = { time: last.time + seconds, open: last.close, high: last.close, low: last.close, close: last.close, volume: 0 };
      if (last.time >= from) out.push(last);
      else out[0] = last; // before the first bar shown: only the price is carried
    }
    if (c.time >= from) out.push(c);
    else out[0] = c;
  }
  return out.filter((c) => c.time >= from);
}

/** Starts every bar where the one before it ended. In a market with few trades the bars would float apart otherwise. */
export function connect(rows: Candle[]): Candle[] {
  return rows.map((c, i) => {
    const open = rows[i - 1]?.close ?? c.open;
    return { ...c, open, high: Math.max(c.high, open), low: Math.min(c.low, open) };
  });
}

/** Average close of the last `n` bars, from the first bar that has enough before it. */
export function movingAverage(rows: Candle[], n: number): { time: number; value: number }[] {
  let sum = 0;
  return rows.flatMap((c, i) => {
    sum += c.close - (i >= n ? rows[i - n]!.close : 0);
    return i >= n - 1 ? [{ time: c.time, value: sum / n }] : [];
  });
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

/** Price and volume change over the last 24 hours, from bars of `length` seconds (oldest first). */
export function dayStats(rows: Candle[], now: number, length = 3_600): { changePct: number | null; volume: number; start: number | null; high: number | null; low: number | null } {
  const from = now - 86_400;
  const day = rows.filter((c) => c.time + length > from);
  const before = rows.filter((c) => c.time + length <= from).at(-1);
  const start = before?.close ?? day[0]?.open;
  const end = day.at(-1)?.close;
  return { changePct: start && end ? (end / start - 1) * 100 : null, volume: day.reduce((s, c) => s + c.volume, 0), start: start ?? null, high: day.length ? Math.max(...day.map((c) => c.high)) : null, low: day.length ? Math.min(...day.map((c) => c.low)) : null };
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
