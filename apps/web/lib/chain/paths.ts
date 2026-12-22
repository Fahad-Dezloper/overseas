/**
 * Testnet path payments for the arbitrage demo and "take delivery". Each is one path-payment
 * operation, so it is atomic: every hop fills at or better than the minimum, or nothing moves.
 * Testnet has no real EURC / GOLD / CETES books, so the demo uses clearly-labelled assets issued by
 * the OrbitFX demo issuer (see deployments/testnet.json → arb_demo).
 */
import { Asset, Horizon, Operation } from "@stellar/stellar-sdk";
import { DEMO_ISSUER } from "../config";
import { classicTx, horizon, USDC } from "./tx";

export const DEMO_ASSETS: Record<string, Asset> = {
  EURC: new Asset("EURC", DEMO_ISSUER),
  GOLD: new Asset("GOLD", DEMO_ISSUER),
  CETES: new Asset("CETES", DEMO_ISSUER),
};

const code = (a: Asset) => (a.isNative() ? "XLM" : a.getCode());
const toAsset = (p: { asset_type: string; asset_code?: string; asset_issuer?: string }) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code!, p.asset_issuer!));
const amt = (n: number) => n.toFixed(7);

type PathRecord = Horizon.ServerApi.PaymentPathRecord;

function best(records: PathRecord[], dest: Asset): PathRecord | undefined {
  return records
    .filter((r) => (dest.isNative() ? r.destination_asset_type === "native" : r.destination_asset_code === dest.getCode() && r.destination_asset_issuer === dest.getIssuer()))
    .sort((a, b) => Number(b.destination_amount) - Number(a.destination_amount))[0];
}

export interface LoopQuote {
  size: number;
  received: number;
  profit: number;
  returnBps: number;
  route: string[];
  path: Asset[];
}

/** Best USDC → pivot → USDC loop on testnet at `size`, over the demo pivots and XLM. */
export async function quoteTestnetLoop(size: number): Promise<LoopQuote | null> {
  const pivots = [Asset.native(), ...Object.values(DEMO_ASSETS)];
  const out = await horizon.strictSendPaths(USDC, amt(size), pivots).call();
  let top: LoopQuote | null = null;
  for (const p of pivots) {
    const leg1 = best(out.records, p);
    if (!leg1) continue;
    const back = await horizon.strictSendPaths(p, leg1.destination_amount, [USDC]).call();
    const leg2 = best(back.records, USDC);
    if (!leg2) continue;
    const path = [...leg1.path.map(toAsset), p, ...leg2.path.map(toAsset)];
    if (path.length > 5) continue;
    const received = Number(leg2.destination_amount);
    const q = { size, received, profit: received - size, returnBps: ((received - size) / size) * 1e4, route: ["USDC", ...path.map(code), "USDC"], path };
    if (!top || q.profit > top.profit) top = q;
  }
  return top;
}

/** Execute a loop with the principal as the minimum receive: it cannot lose USDC (only the fee). */
export function executeLoop(address: string, q: LoopQuote) {
  return classicTx(`Arbitrage loop ${q.route.join(" → ")}`, () => [
    Operation.pathPaymentStrictSend({ sendAsset: USDC, sendAmount: amt(q.size), destination: address, destAsset: USDC, destMin: amt(q.size), path: q.path }),
  ]);
}

export interface DeliveryQuote {
  usdc: number;
  asset: string;
  received: number;
  route: string[];
  path: Asset[];
}

export async function quoteDelivery(asset: string, usdc: number): Promise<DeliveryQuote | null> {
  const to = DEMO_ASSETS[asset];
  if (!to) return null;
  const res = await horizon.strictSendPaths(USDC, amt(usdc), [to]).call();
  const b = best(res.records, to);
  if (!b) return null;
  const path = b.path.map(toAsset);
  return { usdc, asset, received: Number(b.destination_amount), route: ["USDC", ...path.map(code), asset], path };
}

/** Convert USDC into the asset (adds the trustline in the same transaction if missing). */
export function executeDelivery(address: string, q: DeliveryQuote, slippageBps = 50) {
  const to = DEMO_ASSETS[q.asset]!;
  return classicTx(`Take delivery: ${q.usdc} USDC → ${q.asset}`, (account) => {
    const trusts = account.balances.some((b) => "asset_code" in b && b.asset_code === to.getCode() && b.asset_issuer === to.getIssuer());
    return [
      ...(trusts ? [] : [Operation.changeTrust({ asset: to })]),
      Operation.pathPaymentStrictSend({ sendAsset: USDC, sendAmount: amt(q.usdc), destination: address, destAsset: to, destMin: amt((q.received * (10_000 - slippageBps)) / 10_000), path: q.path }),
    ];
  });
}
