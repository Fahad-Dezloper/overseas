/** Whether to deliver an attested order now. Kept free of network calls so every case can be tested. */
import { MAX_RELAY_FEE, REMOTE_FEE_BPS, type SignedOrder } from "@overseas/sdk";

export interface Facts {
  order: SignedOrder;
  /** Seconds since 1970. */
  now: number;
  /** What the swap would return right now, 0n when unknown or impossible. */
  quote: bigint;
  /** What the account holds of the token being sold, or of USDC for a return. */
  balance: bigint;
  /** What delivery costs us, USDC with 6 decimals. */
  cost: bigint;
  /** On the test network we deliver even at a loss. */
  subsidise: boolean;
}

export type Decision = { do: "deliver"; relayFee: bigint } | { do: "wait"; why: string } | { do: "drop"; why: string };

/** Block times lag our clock a little, so wait this long past a deadline before relying on it. */
const CLOCK_MARGIN_SECONDS = 10;

const min = (...v: bigint[]) => v.reduce((a, b) => (a < b ? a : b));

/** What the router will let us keep: the signed fee, its own ceiling, and half of the money at hand. */
export const earnable = (order: SignedOrder, available: bigint) => min(order.maxRelayFee, MAX_RELAY_FEE, available / 2n);

/** USDC that reaches the pool for a purchase. Same sums as OrbitRouter. */
export function buyInput(order: SignedOrder, cost: bigint): bigint {
  const rest = order.usdc - min(cost, earnable(order, order.usdc));
  return rest - (rest * REMOTE_FEE_BPS) / 10_000n;
}

export const isExpired = (order: SignedOrder, now: number) => now > order.deadline + CLOCK_MARGIN_SECONDS;

export function decide(f: Facts): Decision {
  const { order } = f;
  const expired = isExpired(order, f.now);
  if (order.action === "sell") {
    // The asset stays safely in the account.
    if (expired) return { do: "drop", why: "expired before the price was reached" };
    if (f.balance < order.amount) return { do: "wait", why: "the account does not hold the asset yet" };
  }
  // An unfillable order would revert. A purchase that has expired needs no price: it is refunded.
  if (order.action !== "return" && !expired && (f.quote === 0n || f.quote < order.minOut)) return { do: "wait", why: "the price is past the signed minimum" };

  const available = order.action === "buy" ? order.usdc : order.action === "sell" ? f.quote : f.balance + order.usdc;
  const most = earnable(order, available);
  // Never dropped: this order may carry the user's money, and network costs come down again.
  if (most < f.cost && !f.subsidise) return { do: "wait", why: "the network costs more than this order pays" };
  return { do: "deliver", relayFee: min(f.cost, most) };
}
