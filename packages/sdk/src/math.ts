/**
 * Exchange math mirrored from the Rust contracts, with the same rounding (always against the
 * trader, in the vault's favour). Use it to preview fills, fees, liquidation prices and vault
 * figures off-chain; the contract remains the source of truth.
 */
import { BPS, PRICE_SCALE, RATE_SCALE, YEAR } from "./constants.js";

export type Round = "down" | "up";

/** a * b / d, floor ("down") or ceiling ("up"), like `fx_math::mul_div`. */
export function mulDiv(a: bigint, b: bigint, d: bigint, round: Round): bigint {
  if (d === 0n) throw new RangeError("mulDiv: division by zero");
  const p = a * b;
  const q = p / d; // truncates toward zero, like Rust
  const r = p % d;
  if (r === 0n) return q;
  const negative = p < 0n !== d < 0n;
  if (round === "down") return negative ? q - 1n : q;
  return negative ? q : q + 1n;
}

export function bps(amount: bigint, bp: number | bigint, round: Round): bigint {
  return mulDiv(amount, BigInt(bp), BPS, round);
}

/** PnL in USDC units of a position of notional `size`; rounded down (`fx_math::pnl`). */
export function pnl(size: bigint, entryPrice: bigint, exitPrice: bigint, isLong: boolean): bigint {
  if (entryPrice <= 0n || exitPrice <= 0n || size < 0n) throw new RangeError("pnl: bad input");
  const delta = isLong ? exitPrice - entryPrice : entryPrice - exitPrice;
  return mulDiv(size, delta, entryPrice, "down");
}

/** |a - b| / b in bps, rounded up (`fx_math::deviation_bps`). */
export function deviationBps(a: bigint, b: bigint): bigint {
  if (a <= 0n || b <= 0n) throw new RangeError("deviationBps: non-positive price");
  const diff = a > b ? a - b : b - a;
  return mulDiv(diff, BPS, b, "up");
}

/** Rescale a feed price to 14 decimals (`fx_math::normalize_price`). */
export function normalizePrice(price: bigint, fromDecimals: number): bigint {
  if (fromDecimals === 14) return price;
  if (fromDecimals < 14) return price * 10n ** BigInt(14 - fromDecimals);
  return price / 10n ** BigInt(fromDecimals - 14);
}

// ------------------------------------------------------------------ markets

/** The subset of the on-chain `MarketConfig` the math needs. */
export interface MarketParams {
  max_leverage: number;
  min_collateral: bigint;
  open_fee_bps: number;
  close_fee_bps: number;
  maintenance_margin_bps: number;
  liquidation_fee_bps: number;
  max_oi_long: bigint;
  max_oi_short: bigint;
  borrow_rate: bigint;
  funding_factor: bigint;
  max_profit_bps: number;
}

export interface SideState {
  size: bigint;
  units: bigint;
  collateral: bigint;
  max_profit: bigint;
}

export interface MarketStateLike {
  long: SideState;
  short: SideState;
  borrow_index: bigint;
  funding_index: bigint;
  last_accrual: bigint;
}

export interface PositionLike {
  is_long: boolean;
  size: bigint;
  collateral: bigint;
  entry_price: bigint;
  max_profit: bigint;
  borrow_index: bigint;
  funding_index: bigint;
}

/** Open-interest utilisation of the caps in bps, rounded up and capped at 100%. */
export function utilizationBps(st: MarketStateLike, m: MarketParams): bigint {
  const caps = m.max_oi_long + m.max_oi_short;
  if (caps === 0n) return 0n;
  const u = mulDiv(st.long.size + st.short.size, BPS, caps, "up");
  return u < BPS ? u : BPS;
}

/** Borrow and funding indices advanced to `now` (`fees::accrue`). Returns a new state. */
export function accrue<S extends MarketStateLike>(st: S, m: MarketParams, now: bigint): S {
  const elapsed = now > st.last_accrual ? now - st.last_accrual : 0n;
  if (elapsed === 0n) return st;
  const borrow = mulDiv(m.borrow_rate * elapsed, utilizationBps(st, m), BPS, "up");
  const total = st.long.size + st.short.size;
  const funding = total > 0n ? mulDiv(m.funding_factor * elapsed, st.long.size - st.short.size, total, "down") : 0n;
  return { ...st, borrow_index: st.borrow_index + borrow, funding_index: st.funding_index + funding, last_accrual: now };
}

export interface Owed {
  borrow: bigint;
  /** Negative: the position receives funding. */
  funding: bigint;
}

/** Fees a position owes against already-accrued indices (`fees::owed`). */
export function owed(p: PositionLike, st: MarketStateLike): Owed {
  const borrow = mulDiv(p.size, st.borrow_index - p.borrow_index, RATE_SCALE, "up");
  const delta = st.funding_index - p.funding_index;
  const funding = mulDiv(p.size, p.is_long ? delta : -delta, RATE_SCALE, "up");
  return { borrow, funding };
}

export interface HealthView {
  pnl: bigint;
  equity: bigint;
  maintenance: bigint;
  liquidatable: boolean;
}

/** Equity vs maintenance margin at `price` (`liquidation::health_at`). */
export function health(p: PositionLike, st: MarketStateLike, m: MarketParams, price: bigint): HealthView {
  const pl = pnl(p.size, p.entry_price, price, p.is_long);
  const o = owed(p, st);
  const equity = p.collateral + pl - o.borrow - o.funding;
  const maintenance = bps(p.size, m.maintenance_margin_bps, "up");
  return { pnl: pl, equity, maintenance, liquidatable: equity < maintenance };
}

/**
 * Liquidation price given the fees owed now: for a long, the highest price at which the position
 * is liquidatable; for a short, the lowest. Returns 0n if a long can never be liquidated.
 */
export function liquidationPrice(p: PositionLike, st: MarketStateLike, m: MarketParams): bigint {
  const o = owed(p, st);
  const maintenance = bps(p.size, m.maintenance_margin_bps, "up");
  // Liquidatable when pnl < threshold.
  const threshold = maintenance - p.collateral + o.borrow + o.funding;
  const liq = (price: bigint) => price > 0n && pnl(p.size, p.entry_price, price, p.is_long) < threshold;
  // Closed form, then step to the exact boundary of the rounded comparison.
  const move = mulDiv(p.entry_price, threshold, p.size, p.is_long ? "up" : "down");
  let guess = p.is_long ? p.entry_price + move : p.entry_price - move;
  if (p.is_long) {
    if (guess <= 0n) return 0n;
    while (!liq(guess) && guess > 0n) guess -= 1n;
    while (liq(guess + 1n)) guess += 1n;
    return guess;
  }
  if (guess < 1n) guess = 1n;
  while (!liq(guess)) guess += 1n;
  while (guess > 1n && liq(guess - 1n)) guess -= 1n;
  return guess;
}

export interface ClosePreview {
  pnl: bigint;
  closeFee: bigint;
  fees: bigint;
  payout: bigint;
}

/** Trader payout if the position closed at `price` now (`position::settle`). */
export function closePreview(p: PositionLike, st: MarketStateLike, m: MarketParams, price: bigint): ClosePreview {
  const pl = pnl(p.size, p.entry_price, price, p.is_long);
  const closeFee = bps(p.size, m.close_fee_bps, "up");
  const o = owed(p, st);
  const fees = closeFee + o.borrow + o.funding;
  const gross = p.collateral + pl - fees;
  const cap = p.collateral + p.max_profit;
  const payout = gross < 0n ? 0n : gross > cap ? cap : gross;
  return { pnl: pl, closeFee, fees, payout };
}

export interface OpenPreview {
  openFee: bigint;
  /** Collateral after the open fee. */
  collateral: bigint;
  maxProfit: bigint;
  leverage: number;
}

/** Fee and resulting position of an order (`orders::execute_open`). */
export function openPreview(collateral: bigint, size: bigint, m: MarketParams): OpenPreview {
  const openFee = bps(size, m.open_fee_bps, "up");
  const net = collateral - openFee;
  return { openFee, collateral: net, maxProfit: bps(net, m.max_profit_bps, "down"), leverage: Number(size) / Number(net) };
}

/** Borrow fee per year at the current utilisation, in bps of size. */
export function borrowAprBps(st: MarketStateLike, m: MarketParams): number {
  return Number((m.borrow_rate * utilizationBps(st, m) * YEAR) / RATE_SCALE);
}

/** Funding per year in bps of size; positive: longs pay shorts. */
export function fundingAprBps(st: MarketStateLike, m: MarketParams): number {
  const total = st.long.size + st.short.size;
  if (total === 0n) return 0;
  return Number((m.funding_factor * (st.long.size - st.short.size) * YEAR * BPS) / total / RATE_SCALE);
}

// ------------------------------------------------------------------ vault

export const VIRTUAL_SHARES = 1_000_000n;
export const VIRTUAL_ASSETS = 1n;

export function sharesForDeposit(amount: bigint, totalShares: bigint, nav: bigint): bigint {
  return mulDiv(amount, totalShares + VIRTUAL_SHARES, nav + VIRTUAL_ASSETS, "down");
}

export function assetsForShares(shares: bigint, totalShares: bigint, nav: bigint): bigint {
  return mulDiv(shares, nav + VIRTUAL_ASSETS, totalShares + VIRTUAL_SHARES, "down");
}

/** Unrealised PnL of a market side at `price` (`math::side_pnl`). */
export function sidePnl(side: SideState, price: bigint, isLong: boolean): bigint {
  if (side.size === 0n) return 0n;
  return isLong
    ? mulDiv(side.units, price, PRICE_SCALE, "down") - side.size
    : side.size - mulDiv(side.units, price, PRICE_SCALE, "up");
}

/** Side PnL as the vault counts it: losses up to collateral, profits up to the cap. */
export function sideLiability(side: SideState, price: bigint, isLong: boolean): bigint {
  const v = sidePnl(side, price, isLong);
  if (v < -side.collateral) return -side.collateral;
  return v > side.max_profit ? side.max_profit : v;
}
