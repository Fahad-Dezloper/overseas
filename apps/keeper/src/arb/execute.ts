/**
 * Classic Stellar transactions for the arbitrage loop and "take delivery". Both are a single
 * path-payment operation, so they are atomic: every hop fills at or better than the minimum, or the
 * whole transaction fails and nothing moves (only the network fee is spent).
 */
import { Asset, BASE_FEE, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { assetCode } from "@orbitfx/sdk";

const amount = (n: number) => n.toFixed(7);

export interface PathPaymentResult {
  hash: string;
  sent: number;
  received: number;
}

/**
 * Send `sendAmount` of `from` and receive at least `minReceive` of `to` (to self), via `path`.
 * Adds missing trustlines to `to` in the same transaction.
 */
export async function pathPayment(
  horizon: Horizon.Server,
  passphrase: string,
  signer: Keypair,
  from: Asset,
  sendAmount: number,
  to: Asset,
  minReceive: number,
  path: Asset[],
): Promise<PathPaymentResult> {
  const account = await horizon.loadAccount(signer.publicKey());
  const trusts = (a: Asset) => a.isNative() || account.balances.some((b) => "asset_code" in b && b.asset_code === a.getCode() && b.asset_issuer === a.getIssuer());
  const builder = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: passphrase }).setTimeout(60);
  if (!trusts(to)) builder.addOperation(Operation.changeTrust({ asset: to }));
  builder.addOperation(
    Operation.pathPaymentStrictSend({ sendAsset: from, sendAmount: amount(sendAmount), destination: signer.publicKey(), destAsset: to, destMin: amount(minReceive), path }),
  );
  const tx = builder.build();
  tx.sign(signer);
  const before = balanceOf(account.balances, to);
  const res = await horizon.submitTransaction(tx);
  const after = balanceOf((await horizon.loadAccount(signer.publicKey())).balances, to);
  // A loop sends and receives the same asset, so the change in balance is the net result.
  const received = from.equals(to) ? after - before + sendAmount : after - before;
  return { hash: res.hash, sent: sendAmount, received };
}

function balanceOf(balances: Horizon.HorizonApi.BalanceLine[], a: Asset): number {
  const line = balances.find((b) => (a.isNative() ? b.asset_type === "native" : "asset_code" in b && b.asset_code === a.getCode() && b.asset_issuer === a.getIssuer()));
  return line ? Number(line.balance) : 0;
}

/** Run a scanned loop: USDC → path → USDC with the principal as the minimum, so it cannot lose USDC. */
export function executeLoop(horizon: Horizon.Server, passphrase: string, signer: Keypair, usdc: Asset, size: number, path: Asset[]) {
  return pathPayment(horizon, passphrase, signer, usdc, size, usdc, size, path);
}

/**
 * Take delivery: convert a USDC payout into the real asset (EURC, GOLD, CETES …) at the best
 * route Horizon finds, accepting at most `slippageBps` worse than the quote.
 */
export async function takeDelivery(horizon: Horizon.Server, passphrase: string, signer: Keypair, usdc: Asset, usdcAmount: number, to: Asset, slippageBps = 50) {
  const res = await horizon.strictSendPaths(usdc, amount(usdcAmount), [to]).call();
  const best = res.records.reduce<Horizon.ServerApi.PaymentPathRecord | undefined>((b, r) => (!b || Number(r.destination_amount) > Number(b.destination_amount) ? r : b), undefined);
  if (!best) throw new Error(`no route from USDC to ${assetCode(to)}`);
  const quoted = Number(best.destination_amount);
  const path = best.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer)));
  const result = await pathPayment(horizon, passphrase, signer, usdc, usdcAmount, to, (quoted * (10_000 - slippageBps)) / 10_000, path);
  return { ...result, quoted, route: ["USDC", ...path.map(assetCode), assetCode(to)] };
}
