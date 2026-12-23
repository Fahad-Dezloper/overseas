/** Reads Stellar offers and account operations as orders and history. Pure functions. */
import { matchStellar } from "../assets";
import type { NetworkId } from "../config";
import type { RawOffer, RawOperation } from "../horizon";
import type { OpenOrder } from "./book";

/** Open orders between a listed asset and USDC, newest first. Offers made elsewhere on other pairs are left out. */
export function parseOffers(n: NetworkId, raw: RawOffer[]): OpenOrder[] {
  const out: OpenOrder[] = [];
  for (const o of raw) {
    const sell = matchStellar(n, o.selling.asset_code, o.selling.asset_issuer);
    const buy = matchStellar(n, o.buying.asset_code, o.buying.asset_issuer);
    if (!sell || !buy) continue;
    const p = o.price_r.n / o.price_r.d;
    const createdAt = o.last_modified_time ? Date.parse(o.last_modified_time) / 1000 : 0;
    if (buy.id === "USDC") out.push({ id: o.id, side: "sell", assetId: sell.id, price: p, size: Number(o.amount), createdAt });
    // A buy order is an offer selling USDC, so its price is tokens per USDC.
    else if (sell.id === "USDC") out.push({ id: o.id, side: "buy", assetId: buy.id, price: 1 / p, size: Number(o.amount) * p, createdAt });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export interface HistoryItem {
  id: string;
  time: number;
  title: string;
  ok: boolean;
  hash: string;
  /** What left and entered the account. */
  out?: { code: string; amount: number; assetId?: string };
  in?: { code: string; amount: number; assetId?: string };
}

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

/** One line per operation, in plain words. */
export function describeOperation(n: NetworkId, me: string, op: RawOperation): HistoryItem {
  const line = (prefix: string, amount: unknown, src: Rec = op) => {
    const code = str(src[`${prefix}asset_code`]);
    const a = matchStellar(n, code, str(src[`${prefix}asset_issuer`]));
    return { code: a?.code ?? code ?? "XLM", amount: Number(amount), assetId: a?.id };
  };
  const base = { id: op.id, time: Date.parse(op.created_at) / 1000, ok: op.transaction_successful, hash: op.transaction_hash };

  switch (op.type) {
    case "path_payment_strict_send":
    case "path_payment_strict_receive": {
      const sent = line("source_", op.source_amount);
      const got = line("", op.amount);
      if (op.from === op.to) return { ...base, title: "Swap", out: sent, in: got };
      return op.from === me ? { ...base, title: "Sent", out: sent } : { ...base, title: "Received", in: got };
    }
    case "payment":
      return op.from === me ? { ...base, title: "Sent", out: line("", op.amount) } : { ...base, title: "Received", in: line("", op.amount) };
    case "create_account":
      return op.account === me ? { ...base, title: "Account opened", in: { code: "XLM", amount: Number(op.starting_balance), assetId: "XLM" } } : { ...base, title: "Opened an account", out: { code: "XLM", amount: Number(op.starting_balance), assetId: "XLM" } };
    case "manage_buy_offer":
    case "manage_sell_offer":
    case "create_passive_sell_offer":
      return { ...base, title: Number(op.amount) === 0 ? "Order cancelled" : "Limit order placed" };
    case "change_trust":
      return { ...base, title: `${Number(op.limit) === 0 ? "Removed" : "Added"} ${str(op.asset_code) ?? "asset"}` };
    case "invoke_host_function": {
      const changes = (Array.isArray(op.asset_balance_changes) ? op.asset_balance_changes : []) as Rec[];
      const sent = changes.find((c) => c.from === me);
      const got = changes.find((c) => c.to === me);
      return { ...base, title: sent && got ? "Swap" : sent ? "Sent" : got ? "Received" : "Contract call", out: sent && line("", sent.amount, sent), in: got && line("", got.amount, got) };
    }
    default:
      return { ...base, title: op.type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) };
  }
}
