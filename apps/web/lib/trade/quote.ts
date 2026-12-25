/** One quote shape for every route, so the screens do not care where an order is filled. */
import { QuoteError } from "@overseas/sdk";
import { afterSlippage, fromUnits, toUnits } from "../amount";
import { routesOf, USDC, type Asset, type RouteKind } from "../assets";
import { quoteRouter, routerHas, type RouterQuote } from "../chain/router";
import type { PathOrder } from "../chain/stellar";
import type { NetworkId } from "../config";
import { fmtEta } from "../format";
import { fetchBook, fetchPath } from "../horizon";
import { remote, type RemoteQuote } from "../remote";
import { impactPct, stellarFee, type Side } from "./rules";

export interface Fee {
  label: string;
  value: string;
  hint?: string;
}

interface Common {
  /** The chain this quote is filled on. */
  route: RouteKind;
  amountIn: number;
  /** After every fee. */
  received: number;
  minimum: number;
  impact: number | null;
  via: string;
  eta: string;
  fees: Fee[];
  /** The price could not be checked independently, so the user has to agree first. */
  unchecked: boolean;
  /** Unix seconds after which a new quote is needed. */
  expiresAt?: number;
  /** Largest order right now in USDC, when the route reports one. */
  maxUsdc?: number;
}

export type Quote = Common & ({ kind: "path"; order: PathOrder } | { kind: "router"; router: RouterQuote } | { kind: "remote"; remote: RemoteQuote });

export interface QuoteRequest {
  network: NetworkId;
  asset: Asset;
  side: Side;
  /** Decimal text, already validated. */
  amount: string;
  slippageBps: number;
  address?: string;
}

const NETWORK_FEE: Fee = { label: "Stellar network fee", value: "Under 0.01 XLM", hint: "Paid to the Stellar network, not to us." };
const feeText = (n: number) => (n === 0 ? "Free" : `${n < 0.01 ? n.toFixed(4) : n.toFixed(2)} USDC`);

const VENUES = { soroswap: "Soroswap", aquarius: "Aquarius" };

/** What one chain offers for an order. */
export interface RouteOption {
  route: RouteKind;
  /** Null when this chain cannot fill the order. */
  quote: Quote | null;
  /** Why there is no quote, in a few words. */
  note?: string;
}

/** A slow chain must not hold up the price from the other one. */
const COMPARE_TIMEOUT_MS = 6_000;

/** Asks every chain that trades the asset. Fails only when none has a price and at least one gave a reason. */
export async function getQuotes(r: QuoteRequest): Promise<RouteOption[]> {
  const routes = routesOf(r.asset);
  const asked = routes.map((route) => quoteOn(r, route));
  const results = await Promise.allSettled(routes.length > 1 ? asked.map((p) => within(p, COMPARE_TIMEOUT_MS)) : asked);
  const failed = results.find((x) => x.status === "rejected");
  if (failed && !results.some((x) => x.status === "fulfilled" && x.value)) throw failed.reason;
  return results.map((x, i) => {
    const route = routes[i]!;
    if (x.status === "fulfilled") return x.value ? { route, quote: x.value } : { route, quote: null, note: "Cannot fill this amount" };
    return { route, quote: null, note: x.reason instanceof QuoteError ? NOTES[x.reason.code] : "No price right now" };
  });
}

const NOTES: Record<QuoteError["code"], string> = { "too-small": "Amount is too small", "too-large": "Amount is too large", "no-liquidity": "Cannot fill this amount" };

function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("No answer in time")), ms)));
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** Null means nobody can fill this amount right now. */
function quoteOn(r: QuoteRequest, route: RouteKind): Promise<Quote | null> {
  if (route === "base") return remoteQuote(r);
  return r.network === "testnet" && routerHas(r.asset.code) ? testnetQuote(r) : pathQuote(r);
}

async function pathQuote({ network, asset, side, amount, slippageBps }: QuoteRequest): Promise<Quote | null> {
  const units = toUnits(amount);
  if (!units) return null;
  const buy = side === "buy";
  const usdc = USDC[network];
  const buyFee = buy ? feeUnits(units) : 0n;
  const send = units - buyFee;
  const [book, path] = await Promise.all([fetchBook(network, asset, 1), fetchPath(network, buy ? usdc : asset, buy ? asset : usdc, fromUnits(send))]);
  if (!path) return null;
  const gross = toUnits(path.received)!;
  const fee = buy ? buyFee : feeUnits(gross);
  const minimum = afterSlippage(gross, slippageBps);
  const net = (v: bigint) => Number(fromUnits(buy ? v : v - fee));
  return {
    kind: "path",
    route: "stellar",
    amountIn: Number(amount),
    received: net(gross),
    minimum: net(minimum),
    impact: book.mid === null ? null : impactPct(side, Number(fromUnits(send)), Number(fromUnits(gross)), book.mid),
    via: ["Stellar DEX", ...path.path.map((p) => p.code)].join(" via "),
    eta: "about 5 sec",
    fees: [{ label: "Platform fee", value: feeText(Number(fromUnits(fee))), hint: "Free up to 1,000 USDC. 0.10% on the part above." }, NETWORK_FEE],
    unchecked: false,
    order: { network, asset, side, send, minimum, fee, path: path.path },
  };
}

const feeUnits = (usdc: bigint) => toUnits(stellarFee(Number(fromUnits(usdc))).toFixed(7)) ?? 0n;

async function testnetQuote({ asset, side, amount, slippageBps }: QuoteRequest): Promise<Quote | null> {
  const q = await quoteRouter(asset.code, side, amount, slippageBps);
  if (!q) return null;
  return {
    kind: "router",
    route: "stellar",
    amountIn: q.amountIn,
    received: q.received,
    minimum: q.minimum,
    impact: q.costPct,
    via: q.legs.map((l) => `${q.legs.length > 1 ? `${Math.round((Number(l.amountIn) / 1e7 / q.amountIn) * 100)}% ` : ""}${VENUES[l.venue]}`).join(" + "),
    eta: "about 10 sec",
    fees: [{ label: "Platform fee", value: "Free on testnet" }, { label: "Network fee", value: "Test XLM", hint: "Your wallet shows the exact amount before you sign." }],
    unchecked: q.oracle === null,
    router: q,
  };
}

async function remoteQuote({ network, asset, side, amount, slippageBps, address }: QuoteRequest): Promise<Quote> {
  const q = await remote.quote({ network, assetId: asset.id, side, amountIn: amount, slippageBps, stellarAddress: address });
  return {
    kind: "remote",
    route: "base",
    amountIn: Number(q.amountIn),
    received: Number(q.received),
    minimum: Number(q.minimum),
    impact: q.priceImpactPct,
    via: q.via,
    eta: fmtEta(q.etaSeconds),
    fees: q.fees.map((f) => ({ label: f.label, value: feeText(Number(f.amount)), hint: f.hint })),
    unchecked: false,
    expiresAt: q.expiresAt,
    maxUsdc: q.maxUsdc,
    remote: q,
  };
}
