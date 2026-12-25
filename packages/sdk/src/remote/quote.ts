/** Prices orders on Base against live pools, including every fee the user will pay. */
import { type Address, decodeFunctionResult, encodeFunctionData, type PublicClient } from "viem";
import { QUOTE_LENS_CODE } from "../generated/quote-lens.js";
import { lensAbi } from "./abi.js";
import { baseClient } from "./client.js";
import { REMOTE, type RemoteAsset, type RemoteNetwork } from "./network.js";

const BPS = 10_000n;
/** OrbitRouter.FEE_BPS. */
export const REMOTE_FEE_BPS = 20n;
/** OrbitRouter.MAX_RELAY_FEE: 2 USDC. */
export const MAX_RELAY_FEE = 2_000_000n;
/** Smallest order worth its fixed cost, in USDC with 6 decimals. */
export const MIN_REMOTE_ORDER = { testnet: 1_000_000n, mainnet: 20_000_000n } as const;

export interface PoolQuery {
  pool: Address;
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
}

/** Output of each swap, or 0n when the pool cannot fill it. */
export async function quotePools(client: PublicClient, queries: PoolQuery[]): Promise<readonly bigint[]> {
  const { data } = await client.call({ code: QUOTE_LENS_CODE, data: encodeFunctionData({ abi: lensAbi, functionName: "quote", args: [queries] }) });
  if (!data) throw new Error("No answer from Base");
  return decodeFunctionResult({ abi: lensAbi, functionName: "quote", data });
}

export interface RemoteQuote {
  side: "buy" | "sell";
  asset: RemoteAsset;
  pool: Address;
  /** Buy: USDC, 6 decimals. Sell: the asset. */
  amountIn: bigint;
  /** What the user ends up with after all fees. Buy: the asset. Sell: USDC, 6 decimals. */
  amountOut: bigint;
  /** Lowest swap result the user signs. For a sell this is before fees. */
  minOut: bigint;
  /** The least the user can end up with if the order fills. */
  worstOut: bigint;
  /** Fees in USDC, 6 decimals. */
  fees: { platform: bigint; relay: bigint; maxRelay: bigint; circle: bigint };
  /** How much worse the price is than for a tiny order, in basis points. */
  impactBps: number;
}

export class QuoteError extends Error {
  constructor(readonly code: "too-small" | "too-large" | "no-liquidity", message: string) {
    super(message);
    this.name = "QuoteError";
  }
}

const cut = (amount: bigint, bps: bigint) => amount - (amount * bps) / BPS;
const feeOf = (amount: bigint, bps: bigint) => (amount * bps) / BPS;

/** Basis points lost by `out` against the rate a small probe order got. */
export function impactBps(amountIn: bigint, out: bigint, probeIn: bigint, probeOut: bigint): number {
  if (probeIn === 0n || probeOut === 0n || amountIn === 0n) return 0;
  const ideal = (amountIn * probeOut) / probeIn;
  if (ideal <= out) return 0;
  return Number(((ideal - out) * BPS) / ideal);
}

async function best(client: PublicClient, asset: RemoteAsset, tokenIn: Address, tokenOut: Address, amountIn: bigint, probeIn: bigint) {
  const query = (amount: bigint) => asset.pools.map((pool) => ({ pool, tokenIn, tokenOut, amountIn: amount }));
  const out = await quotePools(client, [...query(amountIn), ...query(probeIn)]);
  let top = 0;
  for (let i = 1; i < asset.pools.length; i++) if (out[i]! > out[top]!) top = i;
  if (!out[top]) throw new QuoteError("no-liquidity", `There is no market for ${asset.symbol} at this size right now`);
  return { pool: asset.pools[top]!, out: out[top]!, impact: impactBps(amountIn, out[top]!, probeIn, out[asset.pools.length + top]!) };
}

export async function quoteBuy(net: RemoteNetwork, asset: RemoteAsset, usdc: bigint, slippageBps = 50, client: PublicClient = baseClient(net)): Promise<RemoteQuote> {
  if (usdc < MIN_REMOTE_ORDER[net.id]) throw new QuoteError("too-small", `The smallest order is ${MIN_REMOTE_ORDER[net.id] / 1_000_000n} USDC`);
  if (usdc > BigInt(asset.maxBuy) * 1_000_000n) throw new QuoteError("too-large", `The largest order for ${asset.symbol} is ${asset.maxBuy.toLocaleString("en-US")} USDC`);
  const relay = await relayFee(net, "buy", client);
  if (relay.max * 2n > usdc) throw new QuoteError("too-small", "Base is busy, so this order is too small for its network cost right now");
  const afterRelay = usdc - relay.expected;
  const platform = feeOf(afterRelay, REMOTE_FEE_BPS);
  const { pool, out, impact } = await best(client, asset, net.base.usdc, asset.token, afterRelay - platform, 1_000_000n);
  // If the relayer takes its full allowance, less USDC reaches the pool, so the signed minimum allows for that.
  const worstIn = cut(usdc - relay.max, REMOTE_FEE_BPS);
  const minOut = cut((out * worstIn) / (afterRelay - platform), BigInt(slippageBps));
  return {
    side: "buy", asset, pool, amountIn: usdc, amountOut: out, minOut, worstOut: minOut, impactBps: impact,
    fees: { platform, relay: relay.expected, maxRelay: relay.max, circle: 0n },
  };
}

export async function quoteSell(net: RemoteNetwork, asset: RemoteAsset, amount: bigint, slippageBps = 50, client: PublicClient = baseClient(net)): Promise<RemoteQuote> {
  if (amount <= 0n) throw new QuoteError("too-small", "Enter an amount");
  const probe = 10n ** BigInt(asset.decimals) / 1000n;
  const [relay, swap] = await Promise.all([
    relayFee(net, "sell", client),
    best(client, asset, asset.token, net.base.usdc, amount, probe),
  ]);
  const platform = feeOf(swap.out, REMOTE_FEE_BPS);
  const sent = swap.out - platform - relay.expected;
  if (sent <= 0n) throw new QuoteError("too-small", "This amount is worth less than the network cost of selling it");
  const circle = circleFee(sent);
  const minOut = cut(swap.out, BigInt(slippageBps));
  const worstSent = cut(minOut, REMOTE_FEE_BPS) - relay.max;
  return {
    side: "sell", asset, pool: swap.pool, amountIn: amount, amountOut: sent - circle, minOut,
    worstOut: worstSent > 0n ? worstSent - feeOf(worstSent, CIRCLE_MAX_BPS) - 1n : 0n, impactBps: swap.impact,
    fees: { platform, relay: relay.expected, maxRelay: relay.max, circle },
  };
}

/** The most OrbitRouter offers Circle for the transfer back. */
const CIRCLE_MAX_BPS = 5n;

/** Circle's fast transfer from Base costs 1.3 basis points. Rounded up. */
export function circleFee(usdc: bigint): bigint {
  return (usdc * 13n + 99_999n) / 100_000n;
}

/** Gas used by OrbitRouter.execute, from the fork tests with room for Circle's second signature. */
const GAS = { buy: 620_000n, sell: 420_000n };
const WETH_USDC_POOL = "0xd0b53D9277642d899DF5C87A3966A349A798F224";
const WETH = "0x4200000000000000000000000000000000000006";
/** Covers the final mint on Stellar and Base's data cost, in USDC with 6 decimals. */
const FIXED_COST = 10_000n;

let ethPrice: { at: number; value: Promise<bigint> } | undefined;

/** USDC (6 decimals) for one ETH, from Base mainnet. Cached for a minute. */
export function ethUsd(): Promise<bigint> {
  if (!ethPrice || Date.now() - ethPrice.at > 60_000) {
    const mainnet = REMOTE.mainnet;
    const value = quotePools(baseClient(mainnet), [{ pool: WETH_USDC_POOL, tokenIn: WETH, tokenOut: mainnet.base.usdc, amountIn: 10n ** 16n }]).then((r) => {
      if (!r[0]) throw new Error("No ETH price");
      return r[0] * 100n;
    });
    value.catch(() => (ethPrice = undefined));
    ethPrice = { at: Date.now(), value };
  }
  return ethPrice.value;
}

export function relayCost(gas: bigint, gasPrice: bigint, eth: bigint): { expected: bigint; max: bigint } {
  const network = (gas * gasPrice * eth) / 10n ** 18n;
  const expected = ((network + FIXED_COST) * 125n) / 100n;
  // The signed ceiling leaves room for gas prices to rise before the order lands.
  const max = expected * 3n;
  return { expected, max: max < MAX_RELAY_FEE ? max : MAX_RELAY_FEE };
}

export async function relayFee(net: RemoteNetwork, side: "buy" | "sell", client: PublicClient = baseClient(net)): Promise<{ expected: bigint; max: bigint }> {
  const [gasPrice, eth] = await Promise.all([client.getGasPrice(), ethUsd()]);
  const cost = relayCost(GAS[side], gasPrice, eth);
  if (cost.expected > MAX_RELAY_FEE) throw new QuoteError("no-liquidity", "Base is too busy to trade cheaply right now. Try again later.");
  return cost;
}
