/** Turns a quote into the gateway call the user signs, and reads orders back out of Circle messages. */
import { type Hex, hexToBytes, hexToNumber, size, slice } from "viem";
import type { Client as GatewayClient } from "../generated/gateway/index.js";
import type { RemoteQuote } from "./quote.js";

/**
 * How long a signed order may wait for its price. After this a purchase is refunded and a sale is void.
 * Short, because a waiting order can be filled at its minimum by anyone who moves the price there.
 */
export const ORDER_LIFETIME_SECONDS = 5 * 60;

/** Build the transaction for a quote. `user` is the Stellar address that signs and receives. */
export function placeOrder(gateway: GatewayClient, user: string, quote: RemoteQuote, now = Math.floor(Date.now() / 1000)) {
  const common = {
    user,
    token: hexToBytes(quote.asset.token),
    pool: hexToBytes(quote.pool),
    min_out: quote.minOut,
    deadline: BigInt(now + ORDER_LIFETIME_SECONDS),
    max_relay_fee: quote.fees.maxRelay,
  };
  // Stellar's USDC has seven decimals, Circle's messages and Base have six.
  return quote.side === "buy" ? gateway.buy({ ...common, amount: quote.amountIn * 10n }) : gateway.sell({ ...common, amount: quote.amountIn });
}

export interface SignedOrder {
  action: "return" | "buy" | "sell";
  token: Hex;
  pool: Hex;
  amount: bigint;
  minOut: bigint;
  deadline: number;
  maxRelayFee: bigint;
  /** USDC that travels with the order, 6 decimals. */
  usdc: bigint;
  owner: Hex;
}

const BODY = 148;
const HOOK = BODY + 228;

/** The order inside an attested message, or null when it is not one of ours. Mirrors OrbitRouter._decode. */
export function readOrder(message: Hex): SignedOrder | null {
  if (size(message) !== HOOK + 99) return null;
  const at = (from: number, length: number) => slice(message, HOOK + from, HOOK + from + length);
  const action = (["return", "buy", "sell"] as const)[hexToNumber(at(1, 1))];
  if (hexToNumber(at(0, 1)) !== 1 || !action) return null;
  return {
    action,
    token: at(3, 20),
    pool: at(23, 20),
    amount: BigInt(at(43, 16)),
    minOut: BigInt(at(59, 16)),
    deadline: Number(BigInt(at(75, 8))),
    maxRelayFee: BigInt(at(83, 16)),
    usdc: BigInt(slice(message, BODY + 68, BODY + 100)) - BigInt(slice(message, BODY + 164, BODY + 196)),
    owner: slice(message, BODY + 100, BODY + 132),
  };
}
