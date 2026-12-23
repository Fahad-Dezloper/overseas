/** Market swaps and limit orders with Stellar's own operations: no contract, settled in one ledger. */
import { Asset as StellarAsset, Operation, type Horizon, type xdr } from "@stellar/stellar-sdk";
import { fromUnits, toUnits } from "../amount";
import type { Asset } from "../assets";
import { USDC } from "../assets";
import { FEE_ACCOUNT, type NetworkId } from "../config";
import type { PathQuote } from "../horizon";
import type { OpenOrder } from "../trade/book";
import type { Side } from "../trade/rules";
import { classicTx, type OrderResult } from "./tx";

const chainAsset = (a: { code: string; issuer?: string }) => (a.issuer ? new StellarAsset(a.code, a.issuer) : StellarAsset.native());

function toStellar(a: Asset): StellarAsset {
  if (!a.stellar) throw new Error(`${a.code} does not trade on Stellar.`);
  return chainAsset(a.stellar);
}

/** A trustline for `a` when the account has none, added in the same transaction. */
function trust(account: Horizon.AccountResponse, a: StellarAsset): xdr.Operation[] {
  if (a.isNative() || account.balances.some((b) => "asset_code" in b && b.asset_code === a.getCode() && b.asset_issuer === a.getIssuer())) return [];
  return [Operation.changeTrust({ asset: a })];
}

/** Payment of the trading fee in USDC. An order that owes a fee must not go out without collecting it. */
function feeOps(n: NetworkId, fee: bigint): xdr.Operation[] {
  if (fee <= 0n) return [];
  if (!FEE_ACCOUNT) throw new Error("Orders above 1,000 USDC are not available yet. Try a smaller amount.");
  return [Operation.payment({ destination: FEE_ACCOUNT, asset: toStellar(USDC[n]), amount: fromUnits(fee) })];
}

export interface PathOrder {
  network: NetworkId;
  asset: Asset;
  side: Side;
  /** Amount swapped, after a buy fee is taken off. */
  send: bigint;
  /** Smallest amount the swap may return, before a sell fee. */
  minimum: bigint;
  /** Trading fee in USDC units. */
  fee: bigint;
  path: PathQuote["path"];
}

/** Everything happens together or not at all: trustline, swap with the signed minimum, fee. */
export function executePath(o: PathOrder): Promise<OrderResult> {
  const usdc = USDC[o.network];
  const [from, to] = o.side === "buy" ? [usdc, o.asset] : [o.asset, usdc];
  const label = o.side === "buy" ? `Buy ${o.asset.code} with ${fromUnits(o.send + o.fee)} USDC` : `Sell ${fromUnits(o.send)} ${o.asset.code}`;
  return classicTx(o.network, label, (account) => [
    ...trust(account, toStellar(to)),
    Operation.pathPaymentStrictSend({
      sendAsset: toStellar(from),
      sendAmount: fromUnits(o.send),
      destination: account.accountId(),
      destAsset: toStellar(to),
      destMin: fromUnits(o.minimum),
      path: o.path.map(chainAsset),
    }),
    ...feeOps(o.network, o.fee),
  ]);
}

/** Limit order: `size` in the asset, `price` in USDC per token, both as typed. */
export function placeLimit(n: NetworkId, asset: Asset, side: Side, size: string, price: string): Promise<OrderResult> {
  const usdc = toStellar(USDC[n]);
  const token = toStellar(asset);
  return classicTx(n, `${side === "buy" ? "Buy" : "Sell"} ${size} ${asset.code} at ${price}`, (account) => {
    if (!toUnits(size) || !toUnits(price)) throw new Error("Enter an amount and a price above zero.");
    return side === "buy"
      ? [...trust(account, token), Operation.manageBuyOffer({ selling: usdc, buying: token, buyAmount: size, price, offerId: "0" })]
      : [...trust(account, usdc), Operation.manageSellOffer({ selling: token, buying: usdc, amount: size, price, offerId: "0" })];
  });
}

export function cancelOrder(n: NetworkId, asset: Asset, o: OpenOrder): Promise<OrderResult> {
  const usdc = toStellar(USDC[n]);
  const token = toStellar(asset);
  const [selling, buying] = o.side === "buy" ? [usdc, token] : [token, usdc];
  // Amount 0 deletes the offer. The price is required but not used.
  return classicTx(n, `Cancel ${o.side} order for ${asset.code}`, () => [Operation.manageSellOffer({ selling, buying, amount: "0", price: "1", offerId: o.id })]);
}
