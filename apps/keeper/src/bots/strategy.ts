/**
 * Pure trading logic for the testnet bots. Every bot is a scripted program trading test USDC; none
 * of this is real user activity.
 */
import { PRICE_SCALE } from "@orbitfx/sdk";

export type Style = "momentum" | "contrarian" | "random";

export interface BotProfile {
  identity: string;
  label: string;
  style: Style;
  /** Collateral range per trade, whole USDC. */
  collateral: [number, number];
  /** Leverage range; capped below the market maximum. */
  leverage: [number, number];
  /** How many oracle rounds (5 min each) to hold before closing by hand. */
  holdRounds: [number, number];
  /** Take-profit / stop-loss distance from entry in basis points (0 = none). */
  tpBps: number;
  slBps: number;
  /** Maximum open positions plus pending orders at once. */
  maxOpen: number;
}

export const PROFILES: BotProfile[] = [
  { identity: "orbitfx-bot-1", label: "bot-1 momentum", style: "momentum", collateral: [100, 800], leverage: [2, 5], holdRounds: [2, 6], tpBps: 60, slBps: 40, maxOpen: 3 },
  { identity: "orbitfx-bot-2", label: "bot-2 contrarian", style: "contrarian", collateral: [50, 500], leverage: [3, 8], holdRounds: [1, 4], tpBps: 40, slBps: 40, maxOpen: 3 },
  { identity: "orbitfx-bot-3", label: "bot-3 random swing", style: "random", collateral: [200, 1500], leverage: [1, 3], holdRounds: [3, 9], tpBps: 0, slBps: 0, maxOpen: 2 },
  { identity: "orbitfx-bot-4", label: "bot-4 high leverage", style: "momentum", collateral: [50, 300], leverage: [8, 20], holdRounds: [1, 3], tpBps: 25, slBps: 0, maxOpen: 2 },
];

export type Rng = () => number;

export const between = (rng: Rng, [lo, hi]: [number, number]) => lo + Math.floor(rng() * (hi - lo + 1));

/** Direction from the last few rounds, or a coin flip when there is no history or no move. */
export function side(style: Style, closes: bigint[], rng: Rng): boolean {
  const n = closes.length;
  const move = n >= 2 ? closes[n - 1]! - closes[Math.max(0, n - 4)]! : 0n;
  if (style === "random" || move === 0n) return rng() < 0.5;
  const up = move > 0n;
  return style === "momentum" ? up : !up;
}

export interface OpenPlan {
  isLong: boolean;
  collateral: bigint;
  size: bigint;
  acceptablePrice: bigint;
  tp: bigint;
  sl: bigint;
}

const USDC = 10_000_000n;

/** Order parameters for one trade at `price` (14-decimal), with 2% price protection. */
export function planOpen(p: BotProfile, maxLeverage: number, price: bigint, closes: bigint[], rng: Rng): OpenPlan {
  const isLong = side(p.style, closes, rng);
  const collateral = BigInt(between(rng, p.collateral)) * USDC;
  // Leverage is measured after the open fee, so stay one step under the market maximum.
  const leverage = BigInt(Math.min(between(rng, p.leverage), maxLeverage - 1));
  const away = (bps: number, up: boolean) => (bps === 0 ? 0n : (price * BigInt(up ? 10_000 + bps : 10_000 - bps)) / 10_000n);
  return {
    isLong,
    collateral,
    size: collateral * leverage,
    acceptablePrice: away(200, isLong),
    tp: away(p.tpBps, isLong),
    sl: away(p.slBps, !isLong),
  };
}

/** Price protection for a manual close: accept up to 2% worse than the latest quote. */
export function closeAcceptable(isLong: boolean, price: bigint): bigint {
  return isLong ? (price * 98n) / 100n : (price * 102n) / 100n;
}

/** Whole-USDC display helper for logs. */
export const usdc = (v: bigint) => Number(v) / Number(USDC);
export const px = (v: bigint) => Number(v) / Number(PRICE_SCALE);
