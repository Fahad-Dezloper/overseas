/** Testnet swaps through the OrbitFX swap router (Soroswap and Aquarius pools of demo assets). */
import { adapterClient, PRICE_SCALE, readPools, routerClient, splitRoute, TESTNET, toContractLegs, view, type RouteLeg, type Side } from "@orbitfx/sdk";
import { net, walletSigning, walletTx } from "./tx";

/** Oracle market of each demo token. CETES has no feed. */
const MARKET: Record<string, string | undefined> = { EURC: "EUR", GOLD: "XAU" };
const SLIPPAGE_BPS = 50n;
const ONE = 1e7;

export interface RouterQuote {
  code: string;
  side: Side;
  amountIn: number;
  received: number;
  minimum: number;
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
const minimumOf = (legs: RouteLeg[]) => (legs.reduce((s, l) => s + l.amountOut, 0n) * (10_000n - SLIPPAGE_BPS)) / 10_000n;

async function oraclePrice(code: string): Promise<number | null> {
  const market = MARKET[code];
  if (!market) return null;
  try {
    const q = await view("quote", () => adapterClient(net, TESTNET.contracts.adapter).quote({ market }), 2);
    return Number(q.price) / Number(PRICE_SCALE);
  } catch {
    return null; // stale feed or FX weekend: the contract will not have a price either
  }
}

export async function quoteRouter(code: string, side: Side, amount: number): Promise<RouterQuote | null> {
  const pool = TESTNET.router.pools[code];
  if (!pool) return null;
  const [tokenIn, tokenOut] = tokens(code, side);
  const [pools, oracle] = await Promise.all([readPools(net, TESTNET.router.aquarius, pool, tokenIn, tokenOut), oraclePrice(code)]);
  const legs = splitRoute(pools, BigInt(Math.round(amount * ONE)));
  if (legs.length === 0) return null;
  const received = Number(legs.reduce((s, l) => s + l.amountOut, 0n)) / ONE;
  const fair = oracle === null ? null : side === "buy" ? amount / oracle : amount * oracle;
  return { code, side, amountIn: amount, received, minimum: Number(minimumOf(legs)) / ONE, legs, oracle, costPct: fair === null ? null : (1 - received / fair) * 100 };
}

/** One signature: the contract also adds the output trustline when it is missing. */
export function executeRouter(q: RouterQuote, allowUnchecked: boolean) {
  const [tokenIn, tokenOut] = tokens(q.code, q.side);
  const label = q.side === "buy" ? `Swap ${q.amountIn} USDC → ${q.code}` : `Swap ${q.amountIn} ${q.code} → USDC`;
  return walletTx(label, (address) =>
    routerClient(net, TESTNET.contracts.router, walletSigning(address)).swap({
      user: address,
      token_in: tokenIn,
      token_out: tokenOut,
      amount_in: q.legs.reduce((s, l) => s + l.amountIn, 0n),
      min_out: minimumOf(q.legs),
      legs: toContractLegs(q.legs, tokenIn, tokenOut, TESTNET.router.pools[q.code]!),
      deadline: BigInt(Math.floor(Date.now() / 1000) + 180),
      allow_unchecked: allowUnchecked,
    }),
  );
}
