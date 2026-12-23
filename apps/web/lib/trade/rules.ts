/** Order rules from docs/SPOT-DESIGN.md: fees, limits and the checks an order must pass. Pure functions. */
import type { Asset } from "../assets";

export type Side = "buy" | "sell";

/** Stellar orders: the first 1,000 USDC are free, the part above pays 0.10%. */
export const FREE_USDC = 1_000;
export const STELLAR_FEE_BPS = 10;
/** Smallest real order on the Base route, in USDC. Test orders may be smaller. Below this the network cost is out of proportion. */
export const MIN_BASE_USDC = 20;
/** Price impact in percent at which we warn, and at which we refuse. */
export const IMPACT_WARN_PCT = 0.5;
export const IMPACT_MAX_PCT = 3;
/** The same against Chainlink, all fees included. Looser, because those prices may lag by half a percent. */
export const REFERENCE_WARN_PCT = 1.5;
export const REFERENCE_MAX_PCT = 5;
/** XLM kept aside for network fees on top of the account reserve. */
export const XLM_FEE_BUFFER = 0.05;
/** Extra XLM Stellar locks for each new trustline or open order. */
export const ENTRY_RESERVE_XLM = 0.5;

/** Fee in USDC for a Stellar-route order worth `usdc`. */
export const stellarFee = (usdc: number): number => (usdc > FREE_USDC ? ((usdc - FREE_USDC) * STELLAR_FEE_BPS) / 10_000 : 0);

/** Percent the user gets less than at the middle market price. Negative when they get more. */
export function impactPct(side: Side, amountIn: number, received: number, mid: number): number | null {
  const fair = side === "buy" ? amountIn / mid : amountIn * mid;
  return fair > 0 && Number.isFinite(fair) ? (1 - received / fair) * 100 : null;
}

export interface OrderInput {
  asset: Asset;
  side: Side;
  /** Amount the user pays, in the token they pay with. NaN when the field is empty. */
  amountIn: number;
  /** Dollar value of the order, or null while the price is unknown. */
  usd: number | null;
  impact: number | null;
  /** Percent worse than Chainlink's price, when there is one to compare with. */
  offReference?: number | null;
  /** Largest order right now, when the quote reports one. */
  maxUsdc?: number;
}

export interface Problem {
  /** `block` stops the order, `warn` is shown next to the button. */
  level: "block" | "warn";
  text: string;
}

const money = (n: number) => `${n.toLocaleString("en-US")} USDC`;

/** Limits that apply whoever the user is. Balance checks are in `walletProblem`. */
export function orderProblem({ asset, amountIn, usd, impact, offReference = null, maxUsdc }: OrderInput): Problem | null {
  if (!(amountIn > 0)) return null;
  if (usd !== null && asset.limitUsdc !== undefined && usd > asset.limitUsdc * 1.0001) return { level: "block", text: `The limit for ${asset.code} is ${money(asset.limitUsdc)} per order. Larger orders would move the price against you.` };
  if (usd !== null && asset.route === "base" && !asset.test && usd < MIN_BASE_USDC * 0.999) return { level: "block", text: `The smallest order for ${asset.code} is ${money(MIN_BASE_USDC)}, because it crosses to another network.` };
  if (usd !== null && maxUsdc !== undefined && usd > maxUsdc * 1.0001) return { level: "block", text: `There is room for about ${money(Math.floor(maxUsdc))} of ${asset.code} right now. Try a smaller amount.` };
  if (impact !== null && impact > IMPACT_MAX_PCT) return { level: "block", text: `This order would cost ${impact.toFixed(1)}% against the market price, so it is blocked. Try a smaller amount.` };
  if (offReference !== null && offReference > REFERENCE_MAX_PCT) return { level: "block", text: `This price is ${offReference.toFixed(1)}% worse than Chainlink's price for ${asset.code}, so the order is blocked. The market may be too thin or manipulated.` };
  if (offReference !== null && offReference > REFERENCE_WARN_PCT) return { level: "warn", text: `This price is ${offReference.toFixed(1)}% worse than Chainlink's price for ${asset.code}. Check it before you go on.` };
  if (impact !== null && impact > IMPACT_WARN_PCT) return { level: "warn", text: `This order costs ${impact.toFixed(2)}% against the market price. A smaller amount may get a better price.` };
  return null;
}

export interface WalletFacts {
  exists: boolean;
  /** Spendable balance of the token being paid. */
  available: number;
  /** XLM that can be spent after the account reserve. */
  spendableXlm: number;
  /** The user can already hold the token they receive. */
  canReceive: boolean;
}

export type WalletIssue = "unfunded" | "no-xlm" | "balance";

/** What stops this wallet from sending the order. A missing trustline is not a problem: the order adds it. */
export function walletProblem(w: WalletFacts, amountIn: number, newEntries = w.canReceive ? 0 : 1): WalletIssue | null {
  if (!w.exists) return "unfunded";
  if (amountIn > w.available) return "balance";
  if (w.spendableXlm < newEntries * ENTRY_RESERVE_XLM + XLM_FEE_BUFFER) return "no-xlm";
  return null;
}

/** Which token pair results from choosing `picked` on one side. One side is always USDC. */
export function choosePair(current: { side: Side; assetId: string }, field: "pay" | "receive", picked: string): { side: Side; assetId: string } {
  if (picked === "USDC") return { side: field === "pay" ? "buy" : "sell", assetId: current.assetId };
  return { side: field === "pay" ? "sell" : "buy", assetId: picked };
}
