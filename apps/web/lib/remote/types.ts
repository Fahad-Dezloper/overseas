/**
 * What the app needs from the Base route: buying and selling assets that sit in the user's own
 * account on Base, paid from and back to Stellar USDC. See docs/SPOT-DESIGN.md, "Remote account".
 * Amounts are decimal strings in whole tokens ("12.5"), never base units. Times are unix seconds.
 */
import type { NetworkId } from "../config";
import type { Side } from "../trade/rules";

export interface RemoteAvailability {
  ready: boolean;
  /** One sentence for the user when `ready` is false. */
  reason?: string;
}

export interface FeeLine {
  label: string;
  /** USDC. */
  amount: string;
  hint?: string;
}

export interface RemoteQuote {
  network: NetworkId;
  /** `Asset.id` from lib/assets.ts. */
  assetId: string;
  side: Side;
  amountIn: string;
  /** Expected amount after every fee. */
  received: string;
  /** Enforced on Base: below this nothing is traded, and a buy is refunded. */
  minimum: string;
  /** Percent against the market price, or null when it is not known. */
  priceImpactPct: number | null;
  fees: FeeLine[];
  /** Where the swap happens, for example "Uniswap on Base". */
  via: string;
  etaSeconds: number;
  /** The quote must not be signed after this time. */
  expiresAt: number;
  /** Largest order right now in USDC, recomputed from live liquidity. */
  maxUsdc: number;
  /** Data that `buildOrder` needs back. The app never reads it. */
  context?: unknown;
}

export interface RemoteAccount {
  /** Computed from the Stellar address, so it is known before it is deployed. */
  address: string;
  deployed: boolean;
}

export interface RemoteHolding {
  assetId: string;
  amount: string;
}

/** Steps shown to the user, always in this order. */
export const REMOTE_STAGES = ["signed", "bridged", "swapped", "done"] as const;
export type RemoteStage = (typeof REMOTE_STAGES)[number];

export type RemoteOrderState =
  | "active"
  /** An older order whose current state has not been read from the chains yet. */
  | "checking"
  /** Longer than expected. Funds are safe; nothing to do. */
  | "delayed"
  | "done"
  /** The purchase did not fill and the USDC is on its way back. */
  | "refunding"
  | "refunded"
  /** Failed before any money moved. */
  | "failed";

export interface RemoteOrder {
  /** Hash of the Stellar transaction the user signed. */
  id: string;
  network: NetworkId;
  assetId: string;
  side: Side;
  amountIn: string;
  expected: string;
  /** Set once the order is done. */
  received?: string;
  state: RemoteOrderState;
  /** Stages reached so far, with a link to the transaction that proves each one. */
  reached: Partial<Record<RemoteStage, { at: number; href?: string }>>;
  refund?: { amount: string; href?: string };
  /** One sentence explaining a delay, refund or failure. */
  message?: string;
  createdAt: number;
}

export interface RemoteApi {
  availability(network: NetworkId): RemoteAvailability;
  account(network: NetworkId, stellarAddress: string): Promise<RemoteAccount>;
  holdings(network: NetworkId, stellarAddress: string): Promise<RemoteHolding[]>;
  quote(req: { network: NetworkId; assetId: string; side: Side; amountIn: string; slippageBps: number; stellarAddress?: string }): Promise<RemoteQuote>;
  /** The single Stellar transaction the user signs, unsigned and already simulated. */
  buildOrder(quote: RemoteQuote, stellarAddress: string): Promise<{ xdr: string }>;
  /** Brings USDC that is waiting in the Base account back to the Stellar wallet. Rarely needed. */
  buildReturn(network: NetworkId, stellarAddress: string): Promise<{ xdr: string }>;
  submitReturn(network: NetworkId, signedXdr: string): Promise<void>;
  /** Send the signed transaction. Resolves once Stellar has accepted it. */
  submitOrder(quote: RemoteQuote, signedXdr: string): Promise<RemoteOrder>;
  orderStatus(network: NetworkId, id: string): Promise<RemoteOrder>;
  /** Newest first. Includes the last day's orders placed on other devices. */
  orders(network: NetworkId, stellarAddress: string): Promise<RemoteOrder[]>;
}

export class RemoteUnavailableError extends Error {
  constructor(message = "Buying on Base is not available yet.") {
    super(message);
    this.name = "RemoteUnavailableError";
  }
}
