/** Venue-neutral numbers the terminal derives for display. */
import { toDisplay } from "./format";
import { metaOf } from "./markets";
import type { Candle } from "./venue/types";

export interface DayStats {
  change: number;
  high: number;
  low: number;
  open: number;
}

/** 24h change / range in the market's display quote, from hourly candles plus the latest price. */
export function dayStats(market: string, candles: Candle[] | undefined, latestUsd: number | undefined): DayStats | null {
  if (!candles?.length || !latestUsd) return null;
  const since = Date.now() / 1000 - 86_400;
  const window = candles.filter((c) => c.t + 3600 > since);
  const first = window[0] ?? candles[0]!;
  const open = toDisplay(market, first.o);
  const last = toDisplay(market, latestUsd);
  let high = last;
  let low = last;
  for (const c of window) {
    const a = toDisplay(market, c.h);
    const b = toDisplay(market, c.l);
    high = Math.max(high, a, b);
    low = Math.min(low, a, b);
  }
  return { change: last / open - 1, high, low, open };
}

export interface ChartCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

/**
 * Candles in display units. Oracle-round feeds hold one price per 5-minute bucket, so each candle
 * opens at the previous close (the usual treatment for fixing-style prices). Inverted pairs swap
 * high and low.
 */
export function chartCandles(market: string, candles: Candle[]): ChartCandle[] {
  const out: ChartCandle[] = [];
  let prevClose: number | undefined;
  for (const c of candles) {
    const close = toDisplay(market, c.c);
    const open = prevClose ?? toDisplay(market, c.o);
    const a = toDisplay(market, c.h);
    const b = toDisplay(market, c.l);
    out.push({ time: c.t, open, close, high: Math.max(a, b, open, close), low: Math.min(a, b, open, close) });
    prevClose = close;
  }
  return out;
}

export function sideLabel(market: string, isLong: boolean): string {
  return `${isLong ? "Long" : "Short"} ${metaOf(market).asset}`;
}

/** For inverted pairs, say which way the quoted pair has to move. */
export function directionHint(market: string, isLong: boolean): string {
  const m = metaOf(market);
  const up = m.invert ? !isLong : isLong;
  return `Profits if ${m.pair} ${up ? "rises" : "falls"}`;
}
