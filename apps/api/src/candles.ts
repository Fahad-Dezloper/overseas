/** OHLC candles built from oracle rounds (one price per 300s round). */
export const TIMEFRAMES: Record<string, number> = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14_400, "1d": 86_400 };

export interface Round {
  ts: number;
  price: bigint;
}

export interface Candle {
  /** Bucket start, unix seconds. */
  t: number;
  o: bigint;
  h: bigint;
  l: bigint;
  c: bigint;
  /** Oracle rounds in the bucket. */
  n: number;
}

/** Rounds must be sorted by timestamp ascending. */
export function buildCandles(rounds: Round[], seconds: number): Candle[] {
  const out: Candle[] = [];
  for (const r of rounds) {
    const t = Math.floor(r.ts / seconds) * seconds;
    const last = out.at(-1);
    if (last && last.t === t) {
      if (r.price > last.h) last.h = r.price;
      if (r.price < last.l) last.l = r.price;
      last.c = r.price;
      last.n++;
    } else {
      out.push({ t, o: r.price, h: r.price, l: r.price, c: r.price, n: 1 });
    }
  }
  return out;
}
