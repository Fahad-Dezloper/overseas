/**
 * Cross-currency loop scanner (read-only). For each pivot X it asks Horizon's strict-send path
 * finder for the best USDC → X route and the best X → USDC route at a ladder of sizes. Each leg may
 * itself hop through other assets, so triangles are covered. A loop is profitable at a size when the
 * USDC that comes back exceeds the USDC sent plus the network fee.
 */
import { Asset, Horizon } from "@stellar/stellar-sdk";
import { assetCode, type NamedAsset } from "./assets.js";

/** USDC amounts to test, smallest first. */
export const SIZES = [10, 50, 100, 500, 1_000, 5_000, 10_000, 50_000];
/** One path-payment operation at the network's base fee, 100 stroops. */
export const NETWORK_FEE_XLM = 0.00001;
/** Stellar path payments allow at most 5 intermediate assets. */
const MAX_PATH = 5;

export interface Leg {
  sent: number;
  received: number;
  path: Asset[];
}

export interface LoopQuote {
  size: number;
  received: number;
  /** received − size − network fee, in USDC. */
  profit: number;
  returnBps: number;
  /** Full route for one atomic path payment (intermediates only). */
  path: string[];
  pathAssets: Asset[];
}

export interface LoopReport {
  pivot: string;
  quotes: LoopQuote[];
  best: LoopQuote | null;
  /** Largest tested size that still nets a profit (0 if none). */
  maxProfitableSize: number;
}

/** Combine two legs into one loop quote; null if the route is too long for one operation. */
export function loopQuote(size: number, pivot: Asset, out: Leg, back: Leg, feeUsdc: number): LoopQuote | null {
  const pathAssets = [...out.path, pivot, ...back.path];
  if (pathAssets.length > MAX_PATH) return null;
  const profit = back.received - size - feeUsdc;
  return { size, received: back.received, profit, returnBps: (profit / size) * 10_000, path: pathAssets.map(assetCode), pathAssets };
}

export function summarize(pivot: string, quotes: LoopQuote[]): LoopReport {
  const best = quotes.reduce<LoopQuote | null>((b, q) => (!b || q.profit > b.profit ? q : b), null);
  const maxProfitableSize = Math.max(0, ...quotes.filter((q) => q.profit > 0).map((q) => q.size));
  return { pivot, quotes, best, maxProfitableSize };
}

type PathRecord = Horizon.ServerApi.PaymentPathRecord;

function toLeg(r: PathRecord): Leg {
  return {
    sent: Number(r.source_amount),
    received: Number(r.destination_amount),
    path: r.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer))),
  };
}

const sameAsset = (r: PathRecord, a: Asset) =>
  a.isNative() ? r.destination_asset_type === "native" : r.destination_asset_code === a.getCode() && r.destination_asset_issuer === a.getIssuer();

/** Best (highest destination amount) strict-send path to each destination asset. */
async function bestPaths(horizon: Horizon.Server, from: Asset, amount: number, to: Asset[]): Promise<Map<string, Leg>> {
  const res = await horizon.strictSendPaths(from, amount.toFixed(7), to).call();
  const best = new Map<string, Leg>();
  for (const dest of to) {
    const records = res.records.filter((r) => sameAsset(r, dest));
    const top = records.reduce<PathRecord | undefined>((b, r) => (!b || Number(r.destination_amount) > Number(b.destination_amount) ? r : b), undefined);
    if (top) best.set(assetCode(dest) + (dest.isNative() ? "" : dest.getIssuer()), toLeg(top));
  }
  return best;
}

const keyOf = (a: Asset) => assetCode(a) + (a.isNative() ? "" : a.getIssuer());

export async function scanLoops(horizon: Horizon.Server, usdc: NamedAsset, pivots: NamedAsset[], sizes = SIZES): Promise<LoopReport[]> {
  const quotes = new Map<string, LoopQuote[]>(pivots.map((p) => [p.code, []]));
  for (const size of sizes) {
    const out = await bestPaths(horizon, usdc.asset, size, pivots.map((p) => p.asset));
    const xlm = out.get("XLM");
    const feeUsdc = xlm && xlm.received > 0 ? (NETWORK_FEE_XLM * size) / xlm.received : 0;
    for (const p of pivots) {
      const leg1 = out.get(keyOf(p.asset));
      if (!leg1 || leg1.received <= 0) continue;
      const back = (await bestPaths(horizon, p.asset, leg1.received, [usdc.asset])).get(keyOf(usdc.asset));
      if (!back) continue;
      const q = loopQuote(size, p.asset, leg1, back, feeUsdc);
      if (q) quotes.get(p.code)!.push(q);
    }
  }
  return pivots.map((p) => summarize(p.code, quotes.get(p.code)!)).sort((a, b) => (b.best?.returnBps ?? -Infinity) - (a.best?.returnBps ?? -Infinity));
}
