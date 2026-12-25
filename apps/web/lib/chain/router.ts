/** Testnet swaps through the Overseas swap router (Soroswap and Aquarius pools of demo assets). */
import { adapterClient, PRICE_SCALE, readPools, routerClient, splitRoute, TESTNET, toContractLegs, view, type RouteLeg, type Side } from "@overseas/sdk";
import { afterSlippage, toUnits } from "../amount";
import { testnetRpc, walletSigning, walletTx, type OrderResult } from "./tx";

/** True when the testnet router can swap this token. */
export const routerHas = (code: string) => !!TESTNET.router.pools[code];

/** Oracle market of each demo token. CETES has no feed. */
const MARKET: Record<string, string | undefined> = { EURC: "EUR", GOLD: "XAU" };
const ONE = 1e7;

export interface RouterQuote {
  code: string;
  side: Side;
  amountIn: number;
  received: number;
  minimum: number;
  /** The minimum in base units, as signed. */
  minUnits: bigint;
  legs: RouteLeg[];
  /** USD per token, or null when the contract could not check this swap right now. */
  oracle: number | null;
  /** Difference from the oracle value in percent; positive means the user gets less. */
  costPct: number | null;
}

const tokens = (code: string, side: Side): [string, string] => {
  const token = TESTNET.router.tokens[code]!;
  return side === "buy" ? [TESTNET.contracts.usdc, token] : [token, TESTNET.contracts.usdc];
};
const minimumOf = (legs: RouteLeg[], slippageBps: number) => afterSlippage(legs.reduce((s, l) => s + l.amountOut, 0n), slippageBps);

async function oraclePrice(code: string): Promise<number | null> {
  const market = MARKET[code];
  if (!market) return null;
  try {
    const q = await view("quote", () => adapterClient(testnetRpc, TESTNET.contracts.adapter).quote({ market }), 2);
    return Number(q.price) / Number(PRICE_SCALE);
  } catch {
    return null; // stale feed or FX weekend: the contract will not have a price either
  }
}

export async function quoteRouter(code: string, side: Side, amount: string, slippageBps: number): Promise<RouterQuote | null> {
  const pool = TESTNET.router.pools[code];
  if (!pool) return null;
  const [tokenIn, tokenOut] = tokens(code, side);
  const [pools, oracle] = await Promise.all([readPools(testnetRpc, TESTNET.router.aquarius, pool, tokenIn, tokenOut), oraclePrice(code)]);
  const units = toUnits(amount);
  if (!units) return null;
  const legs = splitRoute(pools, units);
  if (legs.length === 0) return null;
  const amountIn = Number(units) / ONE;
  const received = Number(legs.reduce((s, l) => s + l.amountOut, 0n)) / ONE;
  const fair = oracle === null ? null : side === "buy" ? amountIn / oracle : amountIn * oracle;
  const minUnits = minimumOf(legs, slippageBps);
  return { code, side, amountIn, received, minimum: Number(minUnits) / ONE, minUnits, legs, oracle, costPct: fair === null ? null : (1 - received / fair) * 100 };
}

/** USDC per token in the router's pools, read from a quote for 1 USDC. Null without a pool. */
export async function poolPrice(code: string): Promise<number | null> {
  const pool = TESTNET.router.pools[code];
  if (!pool) return null;
  const legs = splitRoute(await readPools(testnetRpc, TESTNET.router.aquarius, pool, ...tokens(code, "buy")), 10_000_000n);
  const out = legs.reduce((s, l) => s + l.amountOut, 0n);
  return out > 0n ? ONE / Number(out) : null;
}

/** One signature: the contract also adds the output trustline when it is missing. */
export function executeRouter(q: RouterQuote, allowUnchecked: boolean): Promise<OrderResult> {
  const [tokenIn, tokenOut] = tokens(q.code, q.side);
  const label = q.side === "buy" ? `Buy ${q.code} with ${q.amountIn} USDC` : `Sell ${q.amountIn} ${q.code}`;
  return walletTx(label, (address) =>
    routerClient(testnetRpc, TESTNET.contracts.router, walletSigning(address)).swap({
      user: address,
      token_in: tokenIn,
      token_out: tokenOut,
      amount_in: q.legs.reduce((s, l) => s + l.amountIn, 0n),
      min_out: q.minUnits,
      legs: toContractLegs(q.legs, tokenIn, tokenOut, TESTNET.router.pools[q.code]!),
      deadline: BigInt(Math.floor(Date.now() / 1000) + 180),
      allow_unchecked: allowUnchecked,
    }),
  );
}
