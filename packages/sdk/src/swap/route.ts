/**
 * Routes for the on-chain swap router: read both pools, split the order for the most output, and
 * build the contract arguments. Amounts are base units (7 decimals for USDC and the demo assets).
 */
import { Account, Address, BASE_FEE, Contract, nativeToScVal, rpc, scValToNative, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import type { Network } from "../clients.js";
import type { RouterPool } from "../deployment.js";
import type { Leg } from "../generated/swap_router/index.js";

export type Side = "buy" | "sell";

export interface PoolState {
  venue: "soroswap" | "aquarius";
  reserveIn: bigint;
  reserveOut: bigint;
  feeBps: number;
}

export interface RouteLeg {
  venue: PoolState["venue"];
  amountIn: bigint;
  amountOut: bigint;
}

const SOROSWAP_FEE_BPS = 30;
/** The order is split in steps of 1/20: finer splits change the result by less than the slippage limit. */
const STEPS = 20n;

/** Constant-product output. The fee is rounded up, as both venues do. */
export function poolOutput(p: PoolState, amountIn: bigint): bigint {
  if (amountIn <= 0n || p.reserveIn <= 0n || p.reserveOut <= 0n) return 0n;
  const fee = (amountIn * BigInt(p.feeBps) + 9_999n) / 10_000n;
  const net = amountIn - fee;
  return (net * p.reserveOut) / (p.reserveIn + net);
}

/** Best split of `amountIn` over two pools. Legs that would get nothing are left out. */
export function splitRoute(pools: [PoolState, PoolState], amountIn: bigint): RouteLeg[] {
  let best: RouteLeg[] = [];
  let bestOut = 0n;
  for (let i = 0n; i <= STEPS; i++) {
    const first = (amountIn * i) / STEPS;
    const legs = [first, amountIn - first]
      .map((a, n) => ({ venue: pools[n]!.venue, amountIn: a, amountOut: poolOutput(pools[n]!, a) }))
      .filter((l) => l.amountIn > 0n);
    if (legs.some((l) => l.amountOut === 0n)) continue;
    const out = legs.reduce((s, l) => s + l.amountOut, 0n);
    // On a tie keep the single venue: fewer calls, lower fee.
    if (out > bestOut || (out === bestOut && legs.length < best.length)) [best, bestOut] = [legs, out];
  }
  return best;
}

/** Token contracts in the order Aquarius and Soroswap store them (by contract id bytes). */
export function sortTokens(a: string, b: string): [string, string] {
  const [x, y] = [StrKey.decodeContract(a), StrKey.decodeContract(b)];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! < y[i]! ? [a, b] : [b, a];
  return [a, b];
}

const hexBytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));

export function toContractLegs(legs: RouteLeg[], tokenIn: string, tokenOut: string, pool: RouterPool): Leg[] {
  return legs.map((l): Leg =>
    l.venue === "soroswap"
      ? { tag: "Soroswap", values: [l.amountIn, [tokenIn, tokenOut]] }
      : { tag: "Aquarius", values: [l.amountIn, [[sortTokens(tokenIn, tokenOut), hexBytes(pool.aquariusPool), tokenOut]]] },
  );
}

async function read<T>(net: Network, contract: string, method: string, args: xdr.ScVal[] = []): Promise<T> {
  // Simulation needs a well-formed source account but never loads or charges it.
  const source = new Account(StrKey.encodeEd25519PublicKey(new Uint8Array(32) as Buffer), "0");
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: net.passphrase }).addOperation(new Contract(contract).call(method, ...args)).setTimeout(30).build();
  const sim = await new rpc.Server(net.rpcUrl).simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) throw new Error(`${method}: simulation failed`);
  return scValToNative(sim.result.retval) as T;
}

/** Live reserves of both pools, oriented for a swap from `tokenIn` to `tokenOut`. */
export async function readPools(net: Network, aquarius: string, pool: RouterPool, tokenIn: string, tokenOut: string): Promise<[PoolState, PoolState]> {
  const tokens = sortTokens(tokenIn, tokenOut);
  const tokenVec = xdr.ScVal.scvVec(tokens.map((t) => new Address(t).toScVal()));
  const [pair, aqua] = await Promise.all([
    read<[bigint, bigint]>(net, pool.soroswapPair, "get_reserves"),
    read<[bigint, bigint]>(net, aquarius, "get_reserves", [tokenVec, nativeToScVal(hexBytes(pool.aquariusPool))]),
  ]);
  const orient = (r: [bigint, bigint]) => (tokens[0] === tokenIn ? { reserveIn: r[0], reserveOut: r[1] } : { reserveIn: r[1], reserveOut: r[0] });
  return [
    { venue: "soroswap", feeBps: SOROSWAP_FEE_BPS, ...orient(pair) },
    { venue: "aquarius", feeBps: pool.aquariusFeeBps, ...orient(aqua) },
  ];
}
