/** Pure quote maths: unit conversion, costs against a reference price, and ranking. */
import type { ChainId } from "./instruments.js";

export type Side = "buy" | "sell";
export type VenueId = "stellar-dex" | "near-intents" | "lifi";

export const VENUE_NAMES: Record<VenueId, string> = { "stellar-dex": "Stellar DEX", "near-intents": "NEAR Intents", lifi: "LI.FI" };

/** What a venue adapter returns, before costs are compared. Amounts are decimal strings. */
export interface RawQuote {
  venue: VenueId;
  /** Hops or tools the venue uses, for display. */
  via: string[];
  token: { symbol: string; chain: ChainId };
  amountOut: string;
  minOut: string;
  /** Network fees paid on top of the quoted amount, in USD. */
  gasUsd: number;
  etaSeconds: number | null;
  /** Transactions the user signs. EVM token approvals can add one. */
  signatures: number;
  /** The user also needs an EVM wallet with gas. */
  needsEvmWallet: boolean;
}

export interface RankedQuote extends RawQuote {
  /** Amount received after `gasUsd`, in the output unit. Used for ranking. */
  netOut: number;
  /** Cost against the reference price in basis points; negative means better than the reference. */
  costBps: number | null;
  /** Why this route must not be used, or null. */
  blocked: string | null;
}

/** Response of `GET /swap/quote`. */
export interface SwapQuote {
  instrument: string;
  side: Side;
  amountIn: string;
  quotedAt: string;
  /** Oracle price in USD per unit, with its publish time (unix seconds). */
  reference: { usd: number; timestamp: number } | null;
  /** False when the instrument has an oracle feed but it could not be read. */
  referenceOk: boolean;
  routes: RankedQuote[];
  /** Venues that were asked and had nothing, with the reason. */
  unavailable: { venue: VenueId; token: string; chain: string; reason: string }[];
  execution: "quote-only";
}

/** A quote further than this from the reference price, in either direction, is blocked. */
export const MAX_REFERENCE_GAP_BPS = 300;

/** Decimal string to integer base units. Rejects anything that is not a plain positive decimal. */
export function toUnits(amount: string, decimals: number): bigint {
  if (!/^\d{1,15}(\.\d+)?$/.test(amount)) throw new Error("amount must be a positive decimal number");
  const [whole, frac = ""] = amount.split(".");
  if (frac.length > decimals && /[1-9]/.test(frac.slice(decimals))) throw new Error(`amount has more than ${decimals} decimals`);
  return BigInt(whole! + frac.slice(0, decimals).padEnd(decimals, "0"));
}

export function fromUnits(units: string | bigint, decimals: number): string {
  const s = BigInt(units).toString().padStart(decimals + 1, "0");
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return s.slice(0, s.length - decimals) + (decimals > 0 && frac ? `.${frac}` : "");
}

/**
 * Rank routes by amount received after gas; blocked routes go last. `reference` is USD per unit.
 * On a buy the output is the instrument, so gas is converted at the reference, or at the route's
 * own price when there is none. On a sell the output is USDC.
 */
export function rankQuotes(quotes: RawQuote[], side: Side, amountIn: number, reference: number | null): RankedQuote[] {
  const ranked = quotes.map((q): RankedQuote => {
    const out = Number(q.amountOut);
    const usdPerOut = side === "sell" ? 1 : (reference ?? amountIn / out);
    const netOut = out - q.gasUsd / usdPerOut;
    if (reference === null) return { ...q, netOut, costBps: null, blocked: netOut > 0 ? null : "Fees are larger than the trade" };
    const fair = side === "buy" ? amountIn / reference : amountIn * reference;
    const costBps = (1 - netOut / fair) * 10_000;
    // Gas can dominate a tiny trade, so the price check looks at the quote before gas.
    const gapBps = Math.abs(1 - out / fair) * 10_000;
    const blocked = gapBps > MAX_REFERENCE_GAP_BPS ? `Price is ${(gapBps / 100).toFixed(1)}% away from the oracle` : netOut > 0 ? null : "Fees are larger than the trade";
    return { ...q, netOut, costBps, blocked };
  });
  return ranked.sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked) || b.netOut - a.netOut);
}
