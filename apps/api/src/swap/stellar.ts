/** Stellar DEX: order books and AMM pools through Horizon's strict-send path finder. */
import { Asset, type Horizon } from "@stellar/stellar-sdk";
import type { RawQuote, SwapToken } from "@orbitfx/sdk";
import { NoQuote } from "./http.js";

const SLIPPAGE = 0.005;
const asset = (t: SwapToken) => (t.stellar!.issuer ? new Asset(t.stellar!.code, t.stellar!.issuer) : Asset.native());

export async function stellarQuote(horizon: Horizon.Server, from: SwapToken, to: SwapToken, amount: string): Promise<Omit<RawQuote, "token">> {
  const { records } = await horizon.strictSendPaths(asset(from), Number(amount).toFixed(7), [asset(to)]).call();
  const best = records.reduce<(typeof records)[number] | undefined>((b, r) => (!b || Number(r.destination_amount) > Number(b.destination_amount) ? r : b), undefined);
  if (!best) throw new NoQuote("No path at this size");
  return {
    venue: "stellar-dex",
    via: best.path.map((p) => (p.asset_type === "native" ? "XLM" : p.asset_code)),
    amountOut: best.destination_amount,
    minOut: (Number(best.destination_amount) * (1 - SLIPPAGE)).toFixed(7),
    gasUsd: 0,
    etaSeconds: 6,
    signatures: 1,
    needsEvmWallet: false,
  };
}
