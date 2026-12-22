/**
 * FX and gold trade 24/5: closed from Friday 21:00 UTC to Sunday 21:00 UTC, matching the oracle
 * adapter's weekend guard. XLM trades 24/7.
 */
const DAY = 86_400;
const WEEK = 7 * DAY;
// 1970-01-01 was a Thursday; Friday 21:00 UTC is 1 day + 21h after the epoch.
const FRI_CLOSE = DAY + 21 * 3600;
const CLOSED_FOR = 2 * DAY;

export interface Session {
  open: boolean;
  /** Unix seconds of the next open/close transition (undefined for 24/7 markets). */
  changeAt?: number;
}

export function session(fxHours: boolean, now: number): Session {
  if (!fxHours) return { open: true };
  const sinceClose = (((now - FRI_CLOSE) % WEEK) + WEEK) % WEEK;
  if (sinceClose < CLOSED_FOR) return { open: false, changeAt: now - sinceClose + CLOSED_FOR };
  return { open: true, changeAt: now - sinceClose + WEEK };
}

/** Next oracle round boundary after `t`. */
export function nextRound(t: number, round = 300): number {
  return Math.floor(t / round) * round + round;
}
