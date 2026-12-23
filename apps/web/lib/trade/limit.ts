import { SCALE } from "../amount";
import type { Asset } from "../assets";
import type { Problem, Side } from "./rules";

/** A limit price further than this from the market, on the losing side, is treated as a typing mistake. */
export const MAX_BAD_GAP_PCT = 5;

interface LimitInput {
  side: Side;
  price: number;
  /** Best opposite price: the lowest sell order for a buy. */
  best: number | null;
  mid: number | null;
  totalUsdc: number;
  asset: Asset;
}

/** Warn when a limit order would fill at once, and refuse one priced far through the market. */
export function limitCheck({ side, price, best, mid, totalUsdc, asset }: LimitInput): Problem | null {
  if (!(price > 0)) return null;
  if (asset.limitUsdc !== undefined && totalUsdc > asset.limitUsdc) return { level: "block", text: `The limit for ${asset.code} is ${asset.limitUsdc.toLocaleString("en-US")} USDC per order.` };
  const worse = mid ? (side === "buy" ? price / mid - 1 : 1 - price / mid) * 100 : 0;
  if (worse > MAX_BAD_GAP_PCT) return { level: "block", text: `This price is ${worse.toFixed(0)}% ${side === "buy" ? "above" : "below"} the market. Check it for a typing mistake.` };
  if (best !== null && (side === "buy" ? price >= best : price <= best)) return { level: "warn", text: "This price is available now, so the order will fill at once, fully or in part." };
  return null;
}

/**
 * How much of the asset an order is for, from what the user pays. Rounded down, so a buy never costs more
 * than the amount typed. All values have 7 decimals.
 */
export const limitSize = (side: Side, pay: bigint, price: bigint): bigint => (side === "sell" ? pay : price > 0n ? (pay * SCALE) / price : 0n);
