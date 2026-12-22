/**
 * Costs of a leveraged order on Hyperliquid's trade.xyz markets, computed from public data.
 * Formulas: https://hyperliquid.gitbook.io/hyperliquid-docs (trading/fees, trading/liquidations).
 */

export interface BookLevel {
  px: number;
  /** Size in contracts (1 contract is worth `px` USDC). */
  sz: number;
}

export interface OrderBook {
  /** Best first. */
  bids: BookLevel[];
  asks: BookLevel[];
}

export interface PerpSpec {
  maxLeverage: number;
  /** Decimals an order size may have. */
  szDecimals: number;
  deployerFeeScale: number;
  growthMode: boolean;
}

/** Entry-tier rate for taking liquidity, before the market's own scaling. */
export const BASE_TAKER_RATE = 0.00045;

/** Taker fee as a fraction of position size, for an account with no volume or staking discount. */
export function takerFeeRate(spec: Pick<PerpSpec, "deployerFeeScale" | "growthMode">, base = BASE_TAKER_RATE): number {
  const s = spec.deployerFeeScale;
  return base * (s < 1 ? s + 1 : s * 2) * (spec.growthMode ? 0.1 : 1);
}

/** Average price for taking `size` contracts from one side, or null when the visible book is too thin. */
export function averageFill(levels: BookLevel[], size: number): number | null {
  if (!(size > 0)) return null;
  let left = size;
  let cost = 0;
  for (const l of levels) {
    const take = Math.min(left, l.sz);
    cost += take * l.px;
    left -= take;
    if (left <= size * 1e-9) return cost / size;
  }
  return null;
}

export interface PerpEstimate {
  /** Contracts, rounded down to what the market accepts. */
  size: number;
  /** USDC value at the entry price. */
  notional: number;
  entry: number;
  /** Cost of crossing the spread and depth, in USDC against the mid price. */
  impact: number;
  openFee: number;
  /** Null when the position cannot be liquidated above a price of zero. */
  liquidation: number | null;
}

/** Estimate for a market order with isolated margin. Null when the book cannot fill it. */
export function estimatePerp(book: OrderBook, spec: PerpSpec, order: { long: boolean; margin: number; leverage: number }): PerpEstimate | null {
  const bid = book.bids[0]?.px;
  const ask = book.asks[0]?.px;
  if (!bid || !ask || !(order.margin > 0) || !(order.leverage >= 1) || order.leverage > spec.maxLeverage) return null;
  const mid = (bid + ask) / 2;
  const step = 10 ** spec.szDecimals;
  // The epsilon keeps exact sizes such as 0.29 from losing a step to floating point.
  const size = Math.floor(((order.margin * order.leverage) / mid) * step + 1e-9) / step;
  const entry = averageFill(order.long ? book.asks : book.bids, size);
  if (entry === null) return null;
  const notional = size * entry;
  const side = order.long ? 1 : -1;
  const openFee = notional * takerFeeRate(spec);
  // Maintenance margin is half of the initial margin at maximum leverage.
  const l = 1 / (2 * spec.maxLeverage);
  const available = order.margin - openFee - notional * l;
  const liq = entry - (side * available) / size / (1 - l * side);
  return { size, notional, entry, impact: Math.max(0, side * (entry - mid) * size), openFee, liquidation: liq > 0 ? liq : null };
}
